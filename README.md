# ParkTuc — Mapa de Estacionamiento en la Calle (Tucumán)

Aplicación web (PWA mobile-first) que muestra **vereda por vereda** dónde se puede estacionar en la calle en el microcentro de San Miguel de Tucumán, evaluando restricciones horarias en tiempo real e incluyendo un **Modo Admin de relevamiento caminando** + **cola colaborativa de reportes**.

## Qué incluye este MVP

- **Mapa vectorial real sin tapar nombres de calles** (MapLibre GL + OpenFreeMap): todas las líneas de vereda se dibujan desplazadas hacia cada cordón (izquierdo/derecho) y estrictamente **debajo de la capa de nombres de calles**.
- **432 veredas reales del Microcentro SMT** obtenidas de OpenStreetMap (entorno de Plaza Independencia + circuito PIMU), segmentadas cuadra por cuadra con nombres de intersecciones (*"entre Mendoza y San Martín"*) y lado cardinal (*Vereda Norte / Sur / Este / Oeste*).
- **Precarga normativa verificable (sin inventar verdes falsos)**:
  - Carriles exclusivos de colectivos del **PIMU** (mano derecha de Santiago del Estero, Av. Salta–Jujuy, General Paz, Entre Ríos–Monteagudo, Av. Avellaneda / Sáenz Peña).
  - **Calles peatonales** (Muñecas, Mendoza / Isauro Martínez, Congreso).
  - **Semipeatonales de 1 carril** (tramos de 25 de Mayo, San Martín, Laprida, 9 de Julio).
  - El resto figura honestamente como **Sin relevar** (gris punteado) hasta verificarlo en calle.
- **Motor horario en vivo + simulador**: calcula automáticamente si una cuadra con cartel *"No estacionar de X a Y"* o estacionamiento medido está libre **ahora mismo** (o en cualquier día/hora que simules).
- **Reportes colaborativos**: cualquier conductor toca una cuadra, elige el estado/horario y opcionalmente saca una foto del cartel con la cámara del celular.
- **Modo Admin ("Modo Caminata") — oculto en `/admin`**:
  - Entrá a `/admin` (el botón no aparece en la vista pública). Con Supabase configurado usa **email y contraseña reales (Supabase Auth)** validados contra la tabla `public.admin_users`; sin Supabase usa el PIN local `1816`.
  - GPS en vivo, salto rápido a la próxima vereda sin relevar, botón **Opuesta** para mapear ambas veredas de una cuadra en segundos, atajos de horarios, deshacer y backup JSON.
  - **Cola de moderación** para aprobar (y aplicar al mapa en 1 toque) o rechazar reportes de usuarios.

---

## Cómo correrlo en tu PC y probarlo en el celular

```bash
npm install
npm run dev
```

Abrí `http://localhost:5173`. Si estás en el mismo Wi-Fi con tu celular, Vite te muestra una URL de red local (`http://192.168.x.x:5173`) para probarlo directo en la mano.

---

## Cómo conectarlo a Supabase (gratis en la nube)

Por defecto, ParkTuc funciona **sin configurar nada** guardando cambios en `localStorage` (con botón de exportar/importar JSON).

Cuando quieras salir a caminar por el centro con tu celular y que los cambios y reportes de usuarios se sincronicen en la nube:

1. Creá un proyecto gratis en [supabase.com](https://supabase.com).
2. Abrí **SQL Editor** en Supabase, ejecutá [`supabase/schema.sql`](./supabase/schema.sql) y autorizá tu email en `public.admin_users`:
   ```sql
   insert into public.admin_users (email) values ('tu-email@gmail.com') on conflict do nothing;
   ```
3. En **Authentication → Users**, creá tu usuario administrador con ese mismo email y contraseña (activando *Auto Confirm User*).
4. Copiá `.env.example` a `.env` y completá `VITE_SUPABASE_URL` y `VITE_SUPABASE_ANON_KEY`.
5. Subí el proyecto a Vercel con esas mismas variables de entorno. ParkTuc detecta Supabase automáticamente y sincroniza veredas, reportes y fotos de carteles.
