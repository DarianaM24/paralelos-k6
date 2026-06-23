/**
 * ============================================================
 *  K6 - Pruebas de Carga: sistema_contable API
 *  Materia: Paralelos
 * ============================================================
 *
 *  Endpoints cubiertos:
 *    [POST]   /login                  → pública
 *    [POST]   /users                  → pública
 *    [GET]    /users                  → protegida (JWT)
 *    [GET]    /users/:id              → protegida (JWT)
 *    [PUT]    /users/:id              → protegida (JWT)
 *    [DELETE] /users/:id              → protegida (JWT)
 *    [POST]   /notifications/send     → protegida (JWT) + AWS SNS
 *
 *  Escenarios disponibles (seleccionar con --scenario):
 *    smoke  → verifica que la API responde (1 VU, 1 min)
 *    load   → carga normal esperada      (10 VUs, ramp-up/down)
 *    stress → límite de la API           (50 VUs, picos)
 * ============================================================
 */

import http from "k6/http";
import { check, group, sleep } from "k6";
import { Trend, Rate, Counter } from "k6/metrics";

// ─── Métricas personalizadas ──────────────────────────────
const loginDuration   = new Trend("login_duration",   true);
const getUsersDuration = new Trend("get_users_duration", true);
const createUserDuration = new Trend("create_user_duration", true);
const errorRate       = new Rate("error_rate");
const createdUsers    = new Counter("created_users");

// ─── Configuración ────────────────────────────────────────
const BASE_URL = __ENV.BASE_URL || "http://localhost:8080";

// Usuario admin que debe existir en la DB antes de correr las pruebas.
// Créalo con POST /users antes de la primera ejecución, o ajusta aquí.
const ADMIN_EMAIL    = __ENV.ADMIN_EMAIL    || "test@sistema.com";
const ADMIN_PASSWORD = __ENV.ADMIN_PASSWORD || "Test1234";

// ─── Escenarios y Umbrales ────────────────────────────────
export const options = {
  scenarios: {
    // 1. Smoke test: 1 usuario, 1 minuto — solo verifica que todo responde
    smoke: {
      executor: "constant-vus",
      vus: 1,
      duration: "1m",
      tags: { scenario: "smoke" },
    },

    // 2. Load test: carga normal — rampa suave, pico sostenido, bajada
    load: {
      executor: "ramping-vus",
      startVUs: 0,
      stages: [
        { duration: "30s", target: 5  },  // calentamiento
        { duration: "1m",  target: 10 },  // carga normal
        { duration: "30s", target: 10 },  // sostenida
        { duration: "30s", target: 0  },  // enfriamiento
      ],
      tags: { scenario: "load" },
    },

    // 3. Stress test: empuja hasta encontrar el límite
    stress: {
      executor: "ramping-vus",
      startVUs: 0,
      stages: [
        { duration: "30s", target: 10  },
        { duration: "1m",  target: 30  },
        { duration: "1m",  target: 50  },
        { duration: "30s", target: 0   },
      ],
      tags: { scenario: "stress" },
    },
  },

  // ── Umbrales de aceptación ────────────────────────────
  thresholds: {
    // Tiempo de respuesta global
    http_req_duration: [
      "p(95)<800",   // 95% de las peticiones < 800ms
      "p(99)<1500",  // 99% de las peticiones < 1.5s
    ],
    // Tasa de errores HTTP
    http_req_failed: ["rate<0.05"],   // menos del 5% de fallos
    // Métricas personalizadas
    login_duration:      ["p(95)<600"],
    get_users_duration:  ["p(95)<500"],
    create_user_duration:["p(95)<700"],
    error_rate:          ["rate<0.05"],
  },
};

// ═══════════════════════════════════════════════════════════
//  SETUP — corre UNA vez antes de todos los VUs
//  Devuelve el token JWT compartido con todos los VUs
// ═══════════════════════════════════════════════════════════
export function setup() {
  console.log(`\n🚀 Conectando a: ${BASE_URL}`);

  const res = http.post(
    `${BASE_URL}/login`,
    JSON.stringify({ email: ADMIN_EMAIL, password: ADMIN_PASSWORD }),
    { headers: { "Content-Type": "application/json" } }
  );

  const ok = check(res, {
    "setup: login exitoso (200)": (r) => r.status === 200,
    "setup: token recibido":      (r) => {
      try { return !!JSON.parse(r.body).token; }
      catch { return false; }
    },
  });

  if (!ok) {
    console.error(`❌ Login falló en setup. Status: ${res.status}`);
    console.error(`   Body: ${res.body}`);
    console.error(
      `\n   ⚠️  Asegúrate de crear el usuario primero:\n` +
      `   POST ${BASE_URL}/users\n` +
      `   {"name":"Test Admin","email":"${ADMIN_EMAIL}","password":"${ADMIN_PASSWORD}"}\n`
    );
  }

  const token = JSON.parse(res.body).token || "";
  return { token };
}

// ═══════════════════════════════════════════════════════════
//  FUNCIÓN PRINCIPAL — corre en cada VU × iteración
// ═══════════════════════════════════════════════════════════
export default function (data) {
  const { token } = data;

  const authHeaders = {
    headers: {
      "Content-Type":  "application/json",
      "Authorization": `Bearer ${token}`,
    },
  };

  // ── Grupo 1: Autenticación ─────────────────────────────
  group("auth", () => {
    const res = http.post(
      `${BASE_URL}/login`,
      JSON.stringify({ email: ADMIN_EMAIL, password: ADMIN_PASSWORD }),
      { headers: { "Content-Type": "application/json" } }
    );

    loginDuration.add(res.timings.duration);

    const passed = check(res, {
      "login: status 200":    (r) => r.status === 200,
      "login: tiene token":   (r) => {
        try { return !!JSON.parse(r.body).token; }
        catch { return false; }
      },
    });
    errorRate.add(!passed);
  });

  sleep(0.5);

  // ── Grupo 2: CRUD de Usuarios ──────────────────────────
  group("usuarios", () => {

    // GET /users
    const listRes = http.get(`${BASE_URL}/users`, authHeaders);
    getUsersDuration.add(listRes.timings.duration);

    const listPassed = check(listRes, {
      "GET /users: status 200":         (r) => r.status === 200,
      "GET /users: responde array":      (r) => {
        try { return Array.isArray(JSON.parse(r.body)); }
        catch { return false; }
      },
    });
    errorRate.add(!listPassed);

    sleep(0.3);

    // POST /users — crea un usuario único por iteración
    const ts       = Date.now();
    const vuId     = __VU;
    const newUser  = {
      name:     `VU${vuId} User ${ts}`,
      email:    `vu${vuId}_${ts}@test.com`,
      password: "Password123",
    };

    const createRes = http.post(
      `${BASE_URL}/users`,
      JSON.stringify(newUser),
      { headers: { "Content-Type": "application/json" } }
    );
    createUserDuration.add(createRes.timings.duration);

    const createPassed = check(createRes, {
      "POST /users: status 201":  (r) => r.status === 201,
      "POST /users: tiene id":    (r) => {
        try { return !!JSON.parse(r.body).id; }
        catch { return false; }
      },
    });
    errorRate.add(!createPassed);

    if (createPassed) {
      createdUsers.add(1);
      const userId = JSON.parse(createRes.body).id;

      sleep(0.3);

      // GET /users/:id
      const getOneRes = http.get(`${BASE_URL}/users/${userId}`, authHeaders);
      check(getOneRes, {
        "GET /users/:id: status 200": (r) => r.status === 200,
        "GET /users/:id: id correcto": (r) => {
          try { return JSON.parse(r.body).id === userId; }
          catch { return false; }
        },
      });

      sleep(0.3);

      // PUT /users/:id
      const updateRes = http.put(
        `${BASE_URL}/users/${userId}`,
        JSON.stringify({ ...newUser, name: `${newUser.name} (updated)` }),
        authHeaders
      );
      check(updateRes, {
        "PUT /users/:id: status 200": (r) => r.status === 200,
      });

      sleep(0.3);

      // DELETE /users/:id — limpieza
      const deleteRes = http.del(`${BASE_URL}/users/${userId}`, null, authHeaders);
      check(deleteRes, {
        "DELETE /users/:id: status 200": (r) => r.status === 200,
      });
    }
  });

  sleep(0.5);

  // ── Grupo 3: Notificaciones ────────────────────────────
  // ⚠️  Requiere AWS SNS configurado. Se ejecuta solo si
  //     ENABLE_NOTIFICATIONS=true está en las variables de entorno.
  if (__ENV.ENABLE_NOTIFICATIONS === "true") {
    group("notificaciones", () => {
      const notifRes = http.post(
        `${BASE_URL}/notifications/send`,
        JSON.stringify({
          email:   "dest@test.com",
          subject: `Prueba K6 VU${__VU}`,
          message: `Mensaje de carga en iteración ${__ITER}`,
        }),
        authHeaders
      );
      check(notifRes, {
        "POST /notifications/send: status 200": (r) => r.status === 200,
      });
    });
    sleep(0.5);
  }
}

// ═══════════════════════════════════════════════════════════
//  TEARDOWN — corre UNA vez al final, muestra resumen
// ═══════════════════════════════════════════════════════════
export function teardown(data) {
  console.log("\n✅ Prueba finalizada.");
  console.log(`   Token usado: ${data.token ? "✔ válido" : "✘ inválido"}`);
}