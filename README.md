# K6 — Pruebas de Carga: `sistema_contable`
### Materia: Paralelos

---

## Requisitos

- [K6](https://k6.io/docs/get-started/installation/) instalado
- Tu API corriendo (local con Docker o en AWS Lambda)

### Instalar K6

```bash
# macOS
brew install k6

# Ubuntu / Debian
sudo gpg -k
sudo gpg --no-default-keyring --keyring /usr/share/keyrings/k6-archive-keyring.gpg \
     --keyserver hkp://keyserver.ubuntu.com:80 --recv-keys C5AD17C747E3415A3642D57D77C6C491D6AC1D69
echo "deb [signed-by=/usr/share/keyrings/k6-archive-keyring.gpg] https://dl.k6.io/deb stable main" \
     | sudo tee /etc/apt/sources.list.d/k6.list
sudo apt-get update && sudo apt-get install k6

# Windows (Chocolatey)
choco install k6
```

---

## Paso previo: crear usuario de prueba

Antes de correr cualquier escenario, necesitas un usuario en la DB:

```bash
curl -X POST http://localhost:8080/users \
  -H "Content-Type: application/json" \
  -d '{"name":"Test Admin","email":"test@sistema.com","password":"Test1234"}'
```

---

## Estructura de archivos

```
k6-sistema-contable/
└── script.js   ← script principal (todos los escenarios)
└── README.md   ← este archivo
```

---

## Cómo ejecutar

### Variables de entorno disponibles

| Variable              | Valor por defecto        | Descripción                          |
|-----------------------|--------------------------|--------------------------------------|
| `BASE_URL`            | `http://localhost:8080`  | URL base de tu API                   |
| `ADMIN_EMAIL`         | `test@sistema.com`       | Email del usuario de prueba          |
| `ADMIN_PASSWORD`      | `Test1234`               | Contraseña del usuario de prueba     |
| `ENABLE_NOTIFICATIONS`| `false`                  | Activa el test de `/notifications/send` (requiere AWS) |

---

### 1. Smoke Test — verifica que la API responde
> 1 usuario virtual, 1 minuto. Ideal para confirmar que todo está en pie.

```bash
k6 run --scenario smoke script.js
```

Con API en AWS:
```bash
k6 run --scenario smoke \
  -e BASE_URL=https://tu-api-gateway.amazonaws.com/prod \
  -e ADMIN_EMAIL=tu@email.com \
  -e ADMIN_PASSWORD=tuPassword \
  script.js
```

---

### 2. Load Test — carga normal esperada
> Rampa de 0 → 10 VUs, sostenida 1 minuto, bajada suave.

```bash
k6 run --scenario load script.js
```

---

### 3. Stress Test — buscar el límite de la API
> Escala hasta 50 VUs simultáneos.

```bash
k6 run --scenario stress script.js
```

---

### 4. Con notificaciones SNS activadas
```bash
k6 run --scenario load \
  -e ENABLE_NOTIFICATIONS=true \
  script.js
```

---

## Interpretar los resultados

```
✓ login: status 200
✓ GET /users: status 200
✓ POST /users: status 201
...

     █ auth
       ✓ login: status 200
       ✓ login: tiene token

     █ usuarios
       ✓ GET /users: status 200
       ✓ POST /users: status 201
       ✓ GET /users/:id: status 200
       ✓ PUT /users/:id: status 200
       ✓ DELETE /users/:id: status 200

  http_req_duration............: avg=120ms  p(95)=380ms  p(99)=720ms
  http_req_failed..............: 0.00%
  login_duration...............: avg=95ms   p(95)=310ms
  get_users_duration...........: avg=85ms   p(95)=290ms
  error_rate...................: 0.00%
  created_users................: 240
```

### Umbrales (thresholds) — ✓ verde = PASS, ✗ rojo = FAIL

| Métrica                | Umbral configurado     | Significado                        |
|------------------------|------------------------|------------------------------------|
| `http_req_duration`    | p95 < 800ms            | 95% de requests bajo 800ms         |
| `http_req_duration`    | p99 < 1500ms           | 99% de requests bajo 1.5s          |
| `http_req_failed`      | rate < 5%              | Menos del 5% de errores HTTP       |
| `login_duration`       | p95 < 600ms            | Login rápido                       |
| `get_users_duration`   | p95 < 500ms            | GET /users eficiente               |
| `error_rate`           | rate < 5%              | Tasa de errores de negocio < 5%    |

---

## Flujo de prueba por VU

```
setup() ──► obtiene JWT compartido para todos los VUs
    │
    ▼
[Grupo: auth]
  POST /login ──► mide loginDuration

[Grupo: usuarios]
  GET  /users          ──► lista todos
  POST /users          ──► crea usuario único (VU + timestamp)
  GET  /users/:id      ──► verifica el creado
  PUT  /users/:id      ──► actualiza nombre
  DELETE /users/:id    ──► limpia (evita acumulación en DB)

[Grupo: notificaciones] (opcional, con ENABLE_NOTIFICATIONS=true)
  POST /notifications/send

teardown() ──► resumen final
```

---

## Exportar resultados a JSON

```bash
k6 run --scenario load --out json=resultados.json script.js
```

Luego puedes visualizarlos en [K6 Cloud](https://app.k6.io) o con Grafana.