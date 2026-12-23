# Sistema central de acciones de entrada

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Un catálogo central de acciones discretas al que se adaptan teclado, mando PS4/Xbox y emisora RC, y que `main.js` consulte por nombre de acción en vez de por índice de botón/tecla.

**Architecture:** `src/input/actions.js` define cada acción con sus fuentes por contexto (`walk`, `flight`) y por dispositivo: tecla fija, ajuste de teclado, botón fijo o ajuste de mando. Una función pura `resolveActionSources` resuelve las fuentes con la configuración actual. `Input` expone `actionPressed(id, context)` / `actionDown(id, context)`; `main.js` solo usa esas. La configuración existente (localStorage, paneles Teclado y Mando) se conserva tal cual.

**Tech Stack:** JavaScript puro (ESM), Vite, Three.js, `node --test`.

**Spec:** aprobado en conversación (opción 1). Rama `develop`.

## Global Constraints

- No cambiar la configuración actual salvo: a pie, cambiar cámara también con R2 (`cycleCameraButton`), empezar vuelo también con L2 (`retryButton`) y saltar también con X (botón 0).
- Mantener intactos los ajustes guardados (`aerocampo.controller`, `aerocampo.keyboard`, `aerocampo.padId`).
- Comportamiento de vuelo idéntico al actual (excepción del triángulo en reaparecer, botón de modo solo en mando estándar, etc.).
- Español en textos de UI.

## Review Focus

- Mando estándar con `angleDownButton === 3`: el triángulo NO debe reaparecer.
- Emisora RC (mapping no estándar): el botón de modo no debe actuar como en PS4.
- Deduplicar fuentes cuando dos ajustes apuntan al mismo botón (p. ej. `retryButton === 3`).
- Sin mando conectado: `actionPressed` se apoya solo en teclado y no revienta.
- Contexto equivocado (`jump` en vuelo) devuelve vacío.

---

### Task 1: Catálogo central y resolución de fuentes

**Files:**
- Create: `src/input/actions.js`
- Test: `tests/actions.test.mjs`

**Interfaces:**
- Produces: `ACTIONS` (objeto id → `{ label, group, keyboard: {walk?: Source[], flight?: Source[]}, pad: {...} }`), `ACTION_CONTEXTS`, `resolveActionSources(actionId, context, { keyboardSettings, padButtons, padStandard })` → `{ keys: string[], buttons: number[] }`.
- Fuentes: `{ kind:'key', code }`, `{ kind:'kbSetting', id }`, `{ kind:'button', index, standardOnly?, unlessPadRole? }`, `{ kind:'padSetting', id, standardOnly? }`.

- [ ] **Step 1: Escribir test que falla** (`tests/actions.test.mjs`): importa `resolveActionSources` y comprueba:
  - `cameraCycle` en `walk` → `{ keys:['KeyC'], buttons:[1,7] }` con ajustes por defecto.
  - `startOrRetry` en `walk` → `{ keys:['KeyE'], buttons:[3,6] }`.
  - `jump` en `walk` → `{ keys:['Space'], buttons:[0] }`.
  - `jump` en `flight` → `{ keys:[], buttons:[] }`.
  - `retry` en `flight` con `angleDownButton:3` y `padStandard:true` → sin botón 3.
  - `modeButton` en `flight` con `padStandard:false` → `buttons:[]`.
  - dedupe: `startOrRetry` walk con `padButtons.retryButton = 3` → `buttons:[3]`.
- [ ] **Step 2: Ejecutar y ver el fallo** `npm test -- tests/actions.test.mjs` (módulo no encontrado).
- [ ] **Step 3: Implementar `src/input/actions.js`** con el catálogo y el resolutor puro.
- [ ] **Step 4: Ejecutar** `npm test` → todo verde.
- [ ] **Step 5: Commit** `git add src/input/actions.js tests/actions.test.mjs && git commit -m "input: catálogo central de acciones"`.

### Task 2: API de acciones en Input

**Files:**
- Modify: `src/input/Input.js`

**Interfaces:**
- Consumes: `resolveActionSources` de Task 1.
- Produces: `input.setKeyboardActions(settings)`, `input.actionPressed(id, context)`, `input.actionDown(id, context)`.

- [ ] **Step 1:** Importar `resolveActionSources` y `loadKeyboardSettings`; inicializar `this.keyboardSettings = loadKeyboardSettings(storage)`.
- [ ] **Step 2:** Implementar `_actionSources`, `actionPressed` (edge) y `actionDown` (held) usando `wasPressed`/`key`/`padPressed`/`padDown`.
- [ ] **Step 3:** `npm test` y `npm run build`.
- [ ] **Step 4: Commit.**

### Task 3: main.js consulta acciones (paseo, vuelo, pausa)

**Files:**
- Modify: `src/main.js`

- [ ] **Step 1:** Paseo (`updateWalk`): cámara con `actionPressed('cameraCycle','walk')`, salto con `actionPressed('jump','walk')`, empezar vuelo con `actionPressed('startFlight','walk')` (también en cámara libre).
- [ ] **Step 2:** Pausa (`handleUIKeys`): `actionPressed('pause','flight')` en vez de `wasPressed(pause) || padPressed(9)`.
- [ ] **Step 3:** Vuelo (`updateFlight`): cámara, cámara suelo, modos, botones de ángulo/FOV, salir y reaparecer mediante acciones; conservar la lógica de ejes (modo/FW-MR) y el caso del triángulo.
- [ ] **Step 4:** En `KeyboardPanel` pasar `onChange: (s) => input.setKeyboardActions(s)` y llamar una vez tras construirlo.
- [ ] **Step 5:** `npm test` y `npm run build`.
- [ ] **Step 6: Commit.**

### Task 4: Verificación final

- [ ] **Step 1:** `npm test` verde y `npm run build` sin errores.
- [ ] **Step 2:** `grep "padPressed(" src/main.js` solo debe quedar en ramas de ejes justificadas (o ninguna).
- [ ] **Step 3:** Resumen al usuario con los cambios de botones.
