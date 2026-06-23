/**
 * ============================================================
 *  K6 - Actividad 1: Línea Base
 *  Materia: Paralelos
 * ============================================================
 *  Endpoint : POST /notifications/send
 *  VUs      : 10
 *  Duración : 1 minuto
 * ============================================================
 */

import http from "k6/http";
import { check, sleep } from "k6";

const BASE_URL      = __ENV.BASE_URL      || "http://localhost:8080";
const ADMIN_EMAIL   = __ENV.ADMIN_EMAIL   || "test@sistema.com";
const ADMIN_PASSWORD= __ENV.ADMIN_PASSWORD|| "Test1234";

export const options = {
  vus:      10,
  duration: "1m",
};

// ── Setup: obtiene el JWT una sola vez ─────────────────────
export function setup() {
  const res = http.post(
    `${BASE_URL}/login`,
    JSON.stringify({ email: ADMIN_EMAIL, password: ADMIN_PASSWORD }),
    { headers: { "Content-Type": "application/json" } }
  );

  const token = JSON.parse(res.body).token;
  if (!token) {
    console.error(`❌ Login falló. Status: ${res.status} Body: ${res.body}`);
  }
  return { token };
}

// ── VU principal ───────────────────────────────────────────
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
    "status 200":              (r) => r.status === 200,
    "mensaje enviado correctamente": (r) => {
      try { return JSON.parse(r.body).message === "Mensaje enviado correctamente"; }
      catch { return false; }
    },
  });

  sleep(0.5);
}