// ============================================================
// MCP 기초 예제 서버 — Cloudflare Workers
// README.md와 함께 읽으세요. 각 SECTION이 README의 항목과 대응됩니다.
// ============================================================


// ============================================================
// SECTION A: 키워드-수치 데이터
// ============================================================
// 이 객체가 서버의 "두뇌"입니다.
// 키워드를 바꾸거나 수치를 조정하면 서버의 응답이 달라집니다.
// README 8번 "직접 수정해보기" 참고

const FILLET_DATA = {
  "부드러운": 8,
  "따뜻한":   6,
  "친근한":   5,
  "단단한":   1,
  "날카로운": 0,
  "차가운":   1,
};

const CHAMFER_DATA = {
  "예리한":   3,
  "강인한":   2,
  "단단한":   2,
  "부드러운": 0,
  "친근한":   0,
  "따뜻한":   0,
};


// ============================================================
// SECTION B: initialize 응답
// ============================================================
// Claude가 처음 연결할 때 "이 서버가 누구냐"고 묻습니다.
// 서버 이름, 버전, 그리고 어떤 기능(tools)을 지원하는지 알려줍니다.
// README 4번 "핸드셰이크" 참고

function handleInitialize(id) {
  return {
    jsonrpc: "2.0",
    id: id,
    result: {
      protocolVersion: "2024-11-05",
      serverInfo: {
        name: "shape-mcp-server",   // 서버 이름 (자유롭게 변경 가능)
        version: "1.0.0"
      },
      capabilities: {
        tools: {}                   // "툴 기능을 지원합니다"
      }
    }
  };
}


// ============================================================
// SECTION C: tools/list 응답
// ============================================================
// Claude가 "어떤 툴이 있어?"라고 물으면 목록을 반환합니다.
// description이 Claude가 툴을 이해하는 근거입니다. 명확하게 쓰세요.
// README 6번 "툴 스키마" 참고

function handleToolsList(id) {
  return {
    jsonrpc: "2.0",
    id: id,
    result: {
      tools: [
        {
          name: "get_fillet_r",
          description: "디자인 감성어를 입력하면 Rhino 모델링에 쓸 Fillet R 수치(mm)를 반환한다. 모서리를 둥글게 처리할 때 사용.",
          inputSchema: {
            type: "object",
            properties: {
              keyword: {
                type: "string",
                description: "디자인 감성 형용사. 예: 부드러운, 단단한, 따뜻한"
              }
            },
            required: ["keyword"]
          }
        },
        {
          name: "get_chamfer_c",
          description: "디자인 감성어를 입력하면 Rhino 모델링에 쓸 Chamfer C 수치(mm)를 반환한다. 모서리를 직선으로 깎을 때 사용.",
          inputSchema: {
            type: "object",
            properties: {
              keyword: {
                type: "string",
                description: "디자인 감성 형용사. 예: 예리한, 강인한, 단단한"
              }
            },
            required: ["keyword"]
          }
        }
      ]
    }
  };
}


// ============================================================
// SECTION D: tools/call 응답
// ============================================================
// Claude가 실제로 툴을 실행할 때 호출됩니다.
// 요청에서 툴 이름과 인자를 꺼내서 처리하고, 결과를 반환합니다.
// README 3번 "3가지 통신 구조" 참고

function handleToolsCall(id, params) {
  const toolName = params.name;
  const keyword  = params.arguments?.keyword ?? "";

  // --- get_fillet_r ---
  if (toolName === "get_fillet_r") {
    const r = FILLET_DATA[keyword];

    // 키워드가 데이터에 없을 때: 에러 응답
    // README 3번 "에러 응답" 참고
    if (r === undefined) {
      return {
        jsonrpc: "2.0",
        id: id,
        result: {
          content: [
            {
              type: "text",
              text: `알 수 없는 키워드입니다: "${keyword}". 등록된 키워드: ${Object.keys(FILLET_DATA).join(", ")}`
            }
          ],
          isError: true
        }
      };
    }

    // 정상 응답
    return {
      jsonrpc: "2.0",
      id: id,
      result: {
        content: [
          {
            type: "text",
            text: JSON.stringify({ keyword, r })
          }
        ]
      }
    };
  }

  // --- get_chamfer_c ---
  if (toolName === "get_chamfer_c") {
    const c = CHAMFER_DATA[keyword];

    if (c === undefined) {
      return {
        jsonrpc: "2.0",
        id: id,
        result: {
          content: [
            {
              type: "text",
              text: `알 수 없는 키워드입니다: "${keyword}". 등록된 키워드: ${Object.keys(CHAMFER_DATA).join(", ")}`
            }
          ],
          isError: true
        }
      };
    }

    return {
      jsonrpc: "2.0",
      id: id,
      result: {
        content: [
          {
            type: "text",
            text: JSON.stringify({ keyword, c })
          }
        ]
      }
    };
  }

  // --- 존재하지 않는 툴 ---
  // README 3번 "에러 응답" - code -32601: Method not found
  return {
    jsonrpc: "2.0",
    id: id,
    error: {
      code: -32601,
      message: `Tool not found: ${toolName}`
    }
  };
}


// ============================================================
// SECTION E: HTTP 요청 라우팅
// ============================================================
// Cloudflare Workers의 진입점입니다.
// 모든 HTTP 요청이 여기로 들어오고, 메서드에 따라 위의 함수들로 분기합니다.
// README 2번 "HTTP + SSE 연결 방식" 참고

export default {
  async fetch(request) {

    // CORS 헤더 — claude.ai에서 접근할 수 있도록 허용
    const corsHeaders = {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
    };

    // OPTIONS 요청 (브라우저 preflight) 처리
    if (request.method === "OPTIONS") {
      return new Response(null, { headers: corsHeaders });
    }

    // POST /mcp — 실제 MCP 통신
    if (request.method === "POST") {
      let body;
      try {
        body = await request.json();
      } catch {
        return new Response(
          JSON.stringify({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } }),
          { status: 400, headers: { "Content-Type": "application/json", ...corsHeaders } }
        );
      }

      // method에 따라 각 핸들러로 분기
      // README 5번 "반드시 응답해야 하는 메서드" 참고
      let response;
      switch (body.method) {
        case "initialize":
          response = handleInitialize(body.id);
          break;
        case "tools/list":
          response = handleToolsList(body.id);
          break;
        case "tools/call":
          response = handleToolsCall(body.id, body.params);
          break;
        default:
          response = {
            jsonrpc: "2.0",
            id: body.id,
            error: { code: -32601, message: `Method not found: ${body.method}` }
          };
      }

      return new Response(JSON.stringify(response), {
        headers: { "Content-Type": "application/json", ...corsHeaders }
      });
    }

    // GET / — 서버 상태 확인용 (브라우저에서 직접 열어볼 때)
    if (request.method === "GET") {
      return new Response(
        JSON.stringify({
          status: "ok",
          server: "shape-mcp-server",
          tools: ["get_fillet_r", "get_chamfer_c"],
          message: "POST /mcp 로 JSON-RPC 요청을 보내세요."
        }),
        { headers: { "Content-Type": "application/json", ...corsHeaders } }
      );
    }

    return new Response("Method Not Allowed", { status: 405 });
  }
};
