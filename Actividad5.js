/**
 * ============================================================
 *  K6 - Actividad 5: Prueba de Recuperación
 *  Materia: Paralelos
 * ============================================================
 *  Fase 1: Carga alta sostenida (500 VUs × 3 minutos)
 *  Fase 2: Detener con Ctrl+C → observar recuperación en AWS
 * ============================================================
 */

import http from "k6/http";
import { check, sleep } from "k6";

const BASE_URL       = __ENV.BASE_URL       || "http://localhost:8080";
const ADMIN_EMAIL    = __ENV.ADMIN_EMAIL    || "test@sistema.com";
const ADMIN_PASSWORD = __ENV.ADMIN_PASSWORD || "Test1234";

export const options = {
  scenarios: {
    carga_alta: {
      executor: "ramping-vus",
      startVUs: 0,
      stages: [
        { duration: "30s", target: 500 },  // rampa rápida
        { duration: "3m",  target: 500 },  // carga sostenida
        { duration: "10s", target: 500 },  // mantener → Ctrl+C aquí
      ],
    },
  },

  thresholds: {
    // Umbrales informativos, sin abortOnFail
    http_req_duration: ["p(95)<10000"],
    http_req_failed:   ["rate<0.99"],
  },
};

export function setup() {
  const res = http.post(
    `${BASE_URL}/login`,
    JSON.stringify({ email: ADMIN_EMAIL, password: ADMIN_PASSWORD }),
    { headers: { "Content-Type": "application/json" } }
  );
  const token = JSON.parse(res.body).token;
  if (!token) console.error(`❌ Login falló. Status: ${res.status}`);
  console.log("✅ JWT obtenido. Carga alta iniciando...");
  console.log("⚠️  Presiona Ctrl+C en cualquier momento para detener y observar recuperación.");
  return { token };
}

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