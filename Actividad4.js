/**
 * ============================================================
 *  K6 - Actividad 4: Prueba de Estrés
 *  Materia: Paralelos
 * ============================================================
 *  Endpoint : POST /notifications/send
 *  Escenarios: 100 → 250 → 500 → 750 → 1000 → 1500 → 2000 VUs
 *
 *  Se detiene automáticamente si:
 *    ✗ Tasa de errores > 5%
 *    ✗ Latencia p95 > 5 segundos
 * ============================================================
 */

import http from "k6/http";
import { check, sleep } from "k6";

const BASE_URL       = __ENV.BASE_URL       || "http://localhost:8080";
const ADMIN_EMAIL    = __ENV.ADMIN_EMAIL    || "test@sistema.com";
const ADMIN_PASSWORD = __ENV.ADMIN_PASSWORD || "Test1234";

export const options = {
  scenarios: {
    stress: {
      executor: "ramping-vus",
      startVUs: 0,
      stages: [
        // Calentamiento
        { duration: "15s", target: 100  },
        { duration: "1m",  target: 100  },

        { duration: "15s", target: 250  },
        { duration: "1m",  target: 250  },

        { duration: "15s", target: 500  },
        { duration: "1m",  target: 500  },

        { duration: "15s", target: 750  },
        { duration: "1m",  target: 750  },

        { duration: "15s", target: 1000 },
        { duration: "1m",  target: 1000 },

        { duration: "15s", target: 1500 },
        { duration: "1m",  target: 1500 },

        { duration: "15s", target: 2000 },
        { duration: "1m",  target: 2000 },

        // Enfriamiento
        { duration: "30s", target: 0    },
      ],
    },
  },

  // ── Umbrales con parada automática ──────────────────────
  // abortOnFail: detiene la prueba si se cruza el umbral
  thresholds: {
    // Más de 5% de errores → detener
    http_req_failed: [
      { threshold: "rate<0.05", abortOnFail: true, delayAbortEval: "30s" },
    ],
    // Latencia p95 > 5 segundos → detener
    http_req_duration: [
      { threshold: "p(95)<5000", abortOnFail: true, delayAbortEval: "30s" },
    ],
  },
};

// ── Setup: obtiene JWT una sola vez ───────────────────────
export function setup() {
  const res = http.post(
    `${BASE_URL}/login`,
    JSON.stringify({ email: ADMIN_EMAIL, password: ADMIN_PASSWORD }),
    { headers: { "Content-Type": "application/json" } }
  );
  const token = JSON.parse(res.body).token;
  if (!token) console.error(`❌ Login falló. Status: ${res.status}`);
  console.log("✅ JWT obtenido. Iniciando prueba de estrés...");
  return { token };
}

// ── VU principal ──────────────────────────────────────────
export default function (data) {
  const res = http.post(
    `${BASE_URL}/notifications/send`,
    JSON.stringify({
      email:   "test@test.com",
      subject: "Prueba",
      message: "Mensaje de carga",
    }),
    {
      headers: {
        "Content-Type":  "application/json",
        "Authorization": `Bearer ${data.token}`,
      },
    }
  );

  check(res, {
    "status 200": (r) => r.status === 200,
  });

  sleep(0.5);
}