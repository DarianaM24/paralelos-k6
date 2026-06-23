/**
 * ============================================================
 *  K6 - Actividad 2: Incremento Progresivo
 *  Materia: Paralelos
 * ============================================================
 *  Endpoint : POST /notifications/send
 *  Escenarios:
 *    50 VUs  → 2 minutos
 *    100 VUs → 2 minutos
 *    250 VUs → 2 minutos
 *    500 VUs → 2 minutos
 * ============================================================
 */

import http from "k6/http";
import { check, sleep } from "k6";

const BASE_URL       = __ENV.BASE_URL       || "http://localhost:8080";
const ADMIN_EMAIL    = __ENV.ADMIN_EMAIL    || "test@sistema.com";
const ADMIN_PASSWORD = __ENV.ADMIN_PASSWORD || "Test1234";

export const options = {
  scenarios: {
    incremento_progresivo: {
      executor: "ramping-vus",
      startVUs: 0,
      stages: [
        // Rampa a 50 VUs → sostenidos 2 min
        { duration: "15s", target: 50  },
        { duration: "2m",  target: 50  },

        // Rampa a 100 VUs → sostenidos 2 min
        { duration: "15s", target: 100 },
        { duration: "2m",  target: 100 },

        // Rampa a 250 VUs → sostenidos 2 min
        { duration: "15s", target: 250 },
        { duration: "2m",  target: 250 },

        // Rampa a 500 VUs → sostenidos 2 min
        { duration: "15s", target: 500 },
        { duration: "2m",  target: 500 },

        // Enfriamiento
        { duration: "15s", target: 0   },
      ],
    },
  },

  thresholds: {
    http_req_duration: ["p(95)<5000", "p(99)<10000"],
    http_req_failed:   ["rate<0.50"],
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