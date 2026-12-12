# Vorian en Google Play: todo lo que hay que pegar

Preparado el 10 de diciembre de 2026. Cuenta de desarrollador: **Marvex (empresa)**.
Cada sección dice en qué pantalla de Play Console va.

---

## 1. Datos de la app (al crearla)

| Campo | Valor |
|---|---|
| Nombre de la app | Vorian |
| Idioma predeterminado | Español (Latinoamérica) – es-419 |
| App o juego | App |
| Gratis o de pago | Gratis |
| Paquete (va dentro del archivo, no se escribe) | com.carloschiloe.ping |

## 2. Ficha principal de la tienda

**Descripción breve** (máximo 80 caracteres):

> Tu chat con asistente: detecta compromisos y te ayuda a cumplirlos.

**Descripción completa:**

> Vorian es una app de mensajería con un asistente que convierte tus conversaciones en compromisos cumplidos.
>
> Cuando en un chat alguien te pide algo, acuerdan una reunión o te dicen "nos vemos mañana a las seis", Vorian lo reconoce y te propone agendarlo. Tú decides si lo confirmas o lo descartas: nada se agenda ni se envía sin tu permiso.
>
> LO QUE HACE VORIAN
> • Chats, notas de voz, fotos, videos, archivos y llamadas de voz y video.
> • Detecta tareas, plazos y reuniones en tus mensajes y te propone guardarlos.
> • Te avisa antes de cada vencimiento y te resume el día.
> • Te recuerda lo que otros te deben y te ayuda a cobrarlo con un mensaje amable.
> • Habla con Vorian por voz: pregúntale qué tienes pendiente, pídele que responda o que agende.
> • Resume tus reuniones para que no se te escape ningún acuerdo.
>
> MODO CONDUCIR
> Enciéndelo antes de manejar y Vorian te avisa de los mensajes nuevos en voz alta, te los lee si quieres y te deja responder hablando, con la pantalla bloqueada. Siempre te pregunta antes de enviar o agendar algo.
>
> PRIVACIDAD PRIMERO
> Sin publicidad y sin venta de datos. Puedes descargar o eliminar tu información cuando quieras desde la app o desde vorian.app/cuenta/eliminar.
>
> Vorian es un producto de Marvex. Contacto: contacto@marvex.cl

**Datos de contacto:**
- Correo: contacto@marvex.cl
- Sitio web: https://vorian.app
- Política de privacidad: https://vorian.app/privacidad

**Categoría:** Comunicación. **Etiquetas:** Mensajería, Productividad.

**Imágenes que pide Google** (listas el 12 de diciembre de 2026, en la carpeta `imagenes/`):
- Ícono 512 × 512: `imagenes/icono-512.png`.
- Imagen destacada 1024 × 500: `imagenes/destacado-1024x500.png`.
- Capturas del teléfono, 1080 × 1920, en este orden:
  1. `imagenes/captura-1-chat-emi-propuesta.png` — "Vorian entiende tus chats".
  2. `imagenes/captura-2-hoy-sofia-10dic.png` — "Tus pendientes, al día".
  3. `imagenes/captura-3-vor-activo.png` — "Modo conducir".
- Para rehacerlas (por ejemplo, cambiar un texto): `python imagenes/fuente/armar.py`. Las capturas salen de cuentas de prueba (Emi y Sofía), no de chats reales.

## 3. Contenido de la app (formularios obligatorios)

**Política de privacidad:** https://vorian.app/privacidad

**Acceso a la app:** "Todas o algunas funciones están restringidas" → hay que dar una cuenta de prueba para que Google revise. Usar una cuenta de prueba marcada (la creo yo y te paso los datos por un medio seguro, nunca en el chat público).

**Anuncios:** No, la app no tiene anuncios.

**Clasificación de contenido** (cuestionario IARC):
- Categoría: "Redes sociales, comunicación o contenido generado por usuarios".
- Los usuarios pueden comunicarse entre sí: **Sí**.
- Se comparte la ubicación del usuario con otros: **Sí, solo cuando el usuario decide enviarla**.
- Violencia, sexo, drogas, apuestas, lenguaje: **No** (la app no los incluye; lo que escriben los usuarios se puede denunciar).
- Compras digitales: **No**.

**Público objetivo:** 18 años o más. No está dirigida a niños.

**App de noticias:** No. **App de salud:** No. **Gobierno:** No. **Préstamos o finanzas:** No.

**Eliminación de la cuenta:** https://vorian.app/cuenta/eliminar

## 4. Seguridad de los datos (formulario)

- ¿Recopila o comparte datos? **Sí, recopila.**
- ¿Todos los datos van cifrados en tránsito? **Sí.**
- ¿El usuario puede pedir que se eliminen? **Sí** (desde la app y en vorian.app/cuenta/eliminar).
- ¿Se comparten con terceros? **No** (los proveedores que procesan por encargo — Supabase, Render, OpenAI, Google, Agora, Expo — no cuentan como "compartir" según Google).

| Tipo de dato | Se recopila | Para qué | ¿Opcional? |
|---|---|---|---|
| Nombre | Sí | Funciones de la app, administración de la cuenta | No |
| Correo electrónico | Sí | Administración de la cuenta | No |
| Número de teléfono | Sí | Funciones de la app (encontrar contactos) | Sí |
| Mensajes (chats) | Sí | Funciones de la app | No |
| Fotos y videos | Sí | Funciones de la app | Sí |
| Grabaciones de voz o sonido | Sí | Funciones de la app (notas de voz, hablar con Vorian, modo conducir, reuniones) | Sí |
| Archivos y documentos | Sí | Funciones de la app | Sí |
| Ubicación aproximada y precisa | Sí | Funciones de la app (solo cuando el usuario la envía) | Sí |
| Calendario | Sí | Funciones de la app (solo si conecta Google Calendar) | Sí |
| Contactos | Sí | Funciones de la app (encontrar a quién escribir) | Sí |
| Registros de fallos y diagnóstico | Sí | Estadísticas, corregir errores | No |

Ningún dato se usa para publicidad ni se vende.

## 5. Permisos que Google revisa a mano

**Servicio en primer plano con micrófono** (modo conducir) — en *Contenido de la app → Servicios en primer plano*:
- Tipo: **Micrófono**.
- Explicación para pegar:
  > Vorian tiene un "modo conducir" que el usuario enciende a mano antes de manejar. Mientras está encendido, la app escucha con la pantalla bloqueada para que el usuario pueda oír sus mensajes nuevos y responder hablando, sin tocar el teléfono. Se muestra un aviso permanente mientras está activo y se apaga cuando el usuario lo detiene desde ese aviso o desde la app.
- Google pide un **video corto** (YouTube, puede ser "no listado") mostrando cómo se enciende el modo conducir y el aviso permanente. **Grabado el 12-12-2026:** `imagenes/video-modo-conducir-final.mp4` (67 s, con textos en pantalla, sin sonido porque el teléfono no deja grabar la voz de Vorian). La grabación sin editar está en `imagenes/crudas/` y se rearma con `python imagenes/fuente/armar_video.py`. Subirlo a YouTube es publicar: lo hace el dueño o se hace con su «sí, publica».
- Para regrabar: `scrcpy --no-playback --record=archivo.mkv --audio-source=playback --audio-dup`. Sin `--audio-dup` el teléfono queda mudo y parece que Vorian no habla. Antes, apagar Vorian Prueba (puede tener su propio modo conducir prendido) y borrar los avisos del teléfono.
- Guion del video (unos 40 segundos):
  1. Se abre directo la pantalla "Modo conducir" (enlace ping://conducir), para no mostrar chats reales.
  2. Se enciende: Vorian dice «Modo conducir activado. Te aviso cuando te escriban.»
  3. Se baja la cortina de avisos: se ve el aviso permanente "Modo conducir activo" con su botón para terminar.
  4. Se bloquea la pantalla. La cuenta de prueba Emi manda un mensaje; Vorian lo anuncia en voz alta y el dueño responde hablando.
  5. Se desbloquea y se termina el modo desde el aviso: el aviso desaparece.

**Alarmas exactas / pantalla completa** (resumen del día): si Play Console lo pregunta, la explicación es:
  > El usuario programa un resumen diario hablado; la app lo muestra a la hora elegida como una alarma, igual que un despertador.

## 6. Archivo de la app para subir

- Vorian 1.0.6 (versionCode 22), formato para Google Play (.aab), compilación Expo `144fe03f-1f32-46f3-85d6-18ae24fc3032`:
  https://expo.dev/accounts/carloschiloe/projects/mobile/builds/144fe03f-1f32-46f3-85d6-18ae24fc3032
- Firma: dejar que Google Play administre la clave de firma ("Firma de apps de Google Play"), con la clave de subida que ya guarda Expo.

## 7. Pasos que hace el dueño (no los puede hacer nadie más)

1. **Número D-U-N-S de Marvex** (gratis). Marvex Spa ya figura en Dun & Bradstreet (Castro, Isla Vidal Gormaz Villa Guarello 2182, código postal 5700000), pero el número está oculto. Para verlo: reclamar la ficha gratis en
   https://www.dunsguide.com/company/fbfd3e87f713aef00d3cda2cb6b0e856/marvex-spa
   o buscarlo con una cuenta de Apple en https://developer.apple.com/enroll/duns-lookup/
   (La página de dnb.com/duns-number/lookup es solo para empresas de EE. UU.)
2. **Crear la cuenta de desarrollador** como *Organización*, con una cuenta de Google de la empresa (ideal: la de contacto@marvex.cl):
   https://play.google.com/console/signup
3. **Pagar 25 dólares** (una sola vez) con la tarjeta de la empresa.
4. **Verificar la identidad** de Marvex y del representante cuando Google lo pida (documentos y correo/teléfono de contacto).
5. Avisarme cuando la cuenta esté lista: yo creo la app, pego todo lo de este archivo, subo el archivo de la app y dejo la revisión lista para que tú aprietes "Enviar a revisión".

Tiempos aproximados: D-U-N-S de unos días a 2 semanas; verificación de Google de 1 a 7 días; revisión de la primera versión de la app, hasta 7 días.
