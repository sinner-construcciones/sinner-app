// Sinner Construcciones · Avisos de la Agenda (notificaciones al celular)
// Se despliega en Supabase → Edge Functions → nombre: avisos  (con "Verify JWT" DESACTIVADO).
// No necesita ninguna clave: las claves de notificación se generan solas la primera vez
// y quedan guardadas en una tabla privada de la base (nadie las ve desde la app).
// - accion "clave": devuelve la clave pública para que el celular se suscriba.
// - accion "enviar": la llama el reloj de la base (cada 5 minutos) y manda lo que corresponda:
//     · resumen del día a partir de las 8:00 (una vez por día y por persona)
//     · aviso 30 minutos antes de cada pendiente con hora
//     · 16:30 (lun a sáb): a cada encargado de obra (aunque sea admin o tercerizado) que no cargó la bitácora del día en sus obras
//     · 20:00: guarda el informe del día (tabla informes) y le avisa a Tami
//     · y, por las dudas, las novedades que hayan quedado sin mandar
// - accion "novedades": la llama la base apenas alguien carga algo (SQL 13) y le avisa
//     solo a Tami (menos lo que carga ella): bitácora, jornales, gastos, cierres.
import { createClient } from "jsr:@supabase/supabase-js@2";
import webpush from "npm:web-push@3.6.7";

const ORIGENES = ["https://sinner-construcciones.github.io"];
function cors(origin: string | null) {
  const ok = origin && (ORIGENES.includes(origin) || origin.startsWith("http://localhost"));
  return {
    "Access-Control-Allow-Origin": ok ? origin! : ORIGENES[0],
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin",
  };
}
const json = (b: unknown, s: number, h: Record<string, string>) =>
  new Response(JSON.stringify(b), { status: s, headers: { ...h, "Content-Type": "application/json" } });

const HORA_RESUMEN = 8;      // 8:00 de Córdoba
const MIN_ANTES = 30;        // aviso media hora antes
const MIN_BITACORA = 16 * 60 + 30; // 16:30: recordatorio; la bitácora tiene que estar cargada a las 17:00
const HORA_INFORME = 20;     // 20:00: se guarda el informe del día
const DIAS = ["dom", "lun", "mar", "mié", "jue", "vie", "sáb"];

function ahoraCba() { // Argentina: UTC-3 todo el año
  const d = new Date(Date.now() - 3 * 3600e3);
  const iso = d.toISOString();
  return { fecha: iso.slice(0, 10), min: d.getUTCHours() * 60 + d.getUTCMinutes() };
}
const aMin = (h: string) => { const [a, b] = (h || "").split(":").map(Number); return isNaN(a) ? null : a * 60 + (b || 0); };
const fCorta = (f: string) => { const d = new Date(f + "T12:00:00Z"); return DIAS[d.getUTCDay()] + " " + f.slice(8) + "/" + f.slice(5, 7); };

Deno.serve(async (req) => {
  const h = cors(req.headers.get("Origin"));
  if (req.method === "OPTIONS") return new Response("ok", { headers: h });
  if (req.method !== "POST") return json({ error: "Método no permitido" }, 405, h);
  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
  let body: { accion?: string } = {};
  try { body = await req.json(); } catch (_) { /* vacío */ }

  // Claves de notificación (se crean solas una vez)
  let { data: cl } = await db.from("push_claves").select("publica,privada").eq("id", 1).maybeSingle();
  if (!cl) {
    const k = webpush.generateVAPIDKeys();
    await db.from("push_claves").insert({ id: 1, publica: k.publicKey, privada: k.privateKey });
    ({ data: cl } = await db.from("push_claves").select("publica,privada").eq("id", 1).maybeSingle());
  }
  if (!cl) return json({ error: "No se pudieron preparar las claves" }, 500, h);
  if (body.accion === "clave") return json({ publica: cl.publica }, 200, h);
  if (body.accion !== "enviar" && body.accion !== "novedades") return json({ error: "Acción desconocida" }, 400, h);

  webpush.setVapidDetails("mailto:info@sinnerconstrucciones.com", cl.publica, cl.privada);
  let envNov = 0;
  try { envNov = await enviarNovedades(db); } catch (_) { /* si la tabla todavía no existe, sigue */ }
  if (body.accion === "novedades") return json({ ok: true, enviados: envNov }, 200, h);
  const { fecha: hoy, min: ahora } = ahoraCba();

  let informeNuevo: { cobrado: number; salio: number } | null = null;
  if (ahora >= HORA_INFORME * 60) {
    try { informeNuevo = await guardarInforme(db, hoy); } catch (_) { /* si la tabla todavía no existe, sigue */ }
  }

  const [{ data: subs }, { data: perfiles }, { data: ag }] = await Promise.all([
    db.from("push_subs").select("id,user_id,sub"),
    db.from("perfiles").select("id,rol,nombre,usuario"),
    db.from("agenda").select("id,data,creado_por"),
  ]);
  if (!subs || !subs.length) return json({ ok: true, enviados: 0 }, 200, h);
  const admins = (perfiles || []).filter((p) => p.rol === "admin").map((p) => p.id);
  const items = (ag || []).map((r) => ({ id: r.id, ...(r.data as Record<string, any>) })).filter((a) => !a.hecho && a.fecha);
  const paraQuien = (a: any): string[] => a.asignado ? [a.asignado] : admins;

  const yaEnviado = async (clave: string) => {
    const { error } = await db.from("push_log").insert({ clave });
    return !!error; // si ya existía, la inserción falla → ya se mandó
  };
  let enviados = 0;
  const mandar = async (uid: string, msg: Record<string, string>) => {
    for (const s of subs.filter((x) => x.user_id === uid)) {
      try { await webpush.sendNotification(s.sub, JSON.stringify(msg)); enviados++; }
      catch (e: any) { if (e && (e.statusCode === 404 || e.statusCode === 410)) await db.from("push_subs").delete().eq("id", s.id); }
    }
  };
  const usuarios = [...new Set(subs.map((s) => s.user_id))];

  // 0) Informe del día: solo a Tami, apenas queda guardado
  if (informeNuevo) {
    const tami = (perfiles || []).find((p) => p.usuario === "tami" && p.rol === "admin");
    if (tami) await mandar(tami.id, {
      title: "📊 Ya está el informe de hoy",
      body: "Cobrado " + plata(informeNuevo.cobrado) + " · Salió " + plata(informeNuevo.salio),
      tag: "informe-" + hoy, url: "./#informes",
    });
  }
  // 1) Resumen del día (desde las 8:00 hasta el mediodía, una sola vez)
  if (ahora >= HORA_RESUMEN * 60 && ahora < 12 * 60) {
    for (const uid of usuarios) {
      const mios = items.filter((a) => paraQuien(a).includes(uid) && a.fecha <= hoy);
      if (!mios.length) continue;
      if (await yaEnviado("dia|" + uid + "|" + hoy)) continue;
      const deHoy = mios.filter((a) => a.fecha === hoy).sort((a, b) => (a.hora || "99").localeCompare(b.hora || "99"));
      const venc = mios.filter((a) => a.fecha < hoy);
      const lista = deHoy.slice(0, 4).map((a) => (a.hora ? a.hora + " " : "") + a.texto).join(" - ");
      await mandar(uid, {
        title: deHoy.length ? "Hoy tenés " + deHoy.length + " pendiente" + (deHoy.length === 1 ? "" : "s") : "Pendientes vencidos",
        body: (lista || "") + (deHoy.length > 4 ? " ..." : "") + (venc.length ? (lista ? " | " : "") + venc.length + " vencido" + (venc.length === 1 ? "" : "s") + " sin hacer" : ""),
        tag: "dia-" + hoy, url: "./#agenda",
      });
    }
  }
  // 2) Aviso media hora antes de cada pendiente con hora
  for (const a of items.filter((x) => x.fecha === hoy && x.hora)) {
    const m = aMin(a.hora);
    if (m === null || ahora < m - MIN_ANTES || ahora >= m) continue;
    if (await yaEnviado("hora|" + a.id + "|" + a.fecha + "|" + a.hora)) continue;
    for (const uid of paraQuien(a)) {
      if (!usuarios.includes(uid)) continue;
      await mandar(uid, { title: "A las " + a.hora + ": " + a.texto, body: "Hoy " + fCorta(a.fecha) + (a.detalle ? " - " + a.detalle : ""), tag: "hora-" + a.id, url: "./#agenda" });
    }
  }
  // 3) Bitácora: a las 16:30 (lunes a sábado) aviso a cada encargado que no cargó el día en sus obras
  const diaSem = new Date(hoy + "T12:00:00Z").getUTCDay();
  if (diaSem !== 0 && ahora >= MIN_BITACORA && ahora < MIN_BITACORA + 120) {
    // a todos los que figuran como encargados de una obra (también si son administradores, como Lucas)
    const encs = (perfiles || []).filter((p) => (p.rol === "encargado" || p.rol === "admin" || p.rol === "bitacora") && usuarios.includes(p.id));
    if (encs.length) {
      const hace70 = new Date(Date.now() - 70 * 864e5).toISOString().slice(0, 10); // un reporte cubre como mucho 62 días
      const [{ data: obras }, { data: bits }] = await Promise.all([
        db.from("obras").select("id,data"),
        // el día puede estar cargado solo o dentro de un reporte de varios días (fecha a hasta)
        db.from("bitacora").select("data").gte("data->>fecha", hace70).lte("data->>fecha", hoy),
      ]);
      const cargadas = new Set((bits || []).filter((b: any) => b.data && (b.data.fecha === hoy || (b.data.hasta || "") >= hoy)).map((b: any) => b.data && b.data.obra));
      for (const u of encs) {
        const mias = (obras || []).filter((o: any) => {
          const d = o.data || {};
          return !o.id.startsWith("_") && d.estado !== "Terminada" && Array.isArray(d.encargados) && d.encargados.includes(u.id)
            && !(d.fechaInicio && d.fechaInicio > hoy);
        });
        const faltan = mias.filter((o: any) => !cargadas.has(o.id));
        if (!faltan.length) continue;
        if (await yaEnviado("bit|" + u.id + "|" + hoy)) continue;
        const nom = (u.nombre || "").split(/\s+/)[0];
        await mandar(u.id, {
          title: "📒 " + (nom ? nom + ", f" : "F") + "alta la bitácora de hoy",
          body: faltan.map((o: any) => (o.data && o.data.nombre) || o.id).join(", ") + ". Tiene que estar antes de las 17:00 (si no se trabajó, poné el motivo).",
          tag: "bit-" + hoy, url: "./#bitacora",
        });
      }
    }
  }
  // limpieza del registro de envíos viejos
  await db.from("push_log").delete().lt("ts", new Date(Date.now() - 10 * 864e5).toISOString());
  return json({ ok: true, enviados }, 200, h);
});

// ---------- Informe del día: cómo estaba todo a las 20:00 ----------
// Mismas reglas que infCobro / infSale / valorPesos de app.js. Devuelve null si ya estaba guardado.
async function guardarInforme(db: any, hoy: string) {
  const { data: ya, error } = await db.from("informes").select("id").eq("id", hoy).maybeSingle();
  if (error || ya) return null;
  const [rm, rc, ro, rb, rj] = await Promise.all([
    db.from("movimientos").select("id,data").eq("data->>fecha", hoy),
    db.from("movimientos").select("id,data").eq("data->>tipo", "cambio").lte("data->>fecha", hoy),
    db.from("obras").select("id"),
    db.from("bitacora").select("id,data").lte("data->>fecha", hoy).or("data->>fecha.eq." + hoy + ",data->>hasta.gte." + hoy),
    db.from("jornales").select("id").eq("data->>fecha", hoy),
  ]);
  if (rm.error || rc.error || ro.error || rb.error || rj.error) return null; // se reintenta en 5 minutos
  const obras = new Set(ro.data.map((o: any) => o.id));
  const cambios = rc.data.map((r: any) => r.data).filter((m: any) => +m.usd)
    .sort((a: any, b: any) => (b.fecha || "").localeCompare(a.fecha || "") || (b.creado || 0) - (a.creado || 0));
  const pesos = (m: any) => {
    if (m.moneda !== "USD") return +m.monto || 0;
    const x = cambios.find((c: any) => c.caja === m.caja) || cambios[0];
    return x ? (+m.usd || 0) * x.monto / x.usd : +m.monto || 0;
  };
  const M = rm.data.map((r: any) => ({ ...r.data, id: r.id }));
  const cobro = (m: any) => m.tipo === "ingreso" && (obras.has(m.obra) || (m.obra === "_empresa" && /^pago (recibido|de cliente)/i.test(m.categoria || "")));
  const sale = (m: any) => (m.tipo === "pagoTarjeta" || (m.tipo === "egreso" && m.pago !== "tarjeta")) && m.obra !== "_federico" && !/pr[eé]stamo/i.test(m.categoria || "");
  const suma = (f: (m: any) => boolean) => Math.round(M.filter(f).reduce((a: number, m: any) => a + pesos(m), 0));
  const data = {
    fecha: hoy, guardado: Date.now(), cobrado: suma(cobro), salio: suma(sale),
    movs: Object.fromEntries(M.map((m: any) => [m.id, [m.tipo, +m.monto || 0, +m.usd || 0, m.caja || "", m.obra || ""].join("|")])),
    bit: rb.data.map((b: any) => b.id), jor: rj.data.map((j: any) => j.id),
  };
  const { error: e2 } = await db.from("informes").insert({ id: hoy, data });
  return e2 ? null : { cobrado: data.cobrado, salio: data.salio };
}

// ---------- Novedades (campanita): avisar a los administradores al instante ----------
const plata = (n: unknown) => "$ " + Math.round(Number(n) || 0).toLocaleString("es-AR");
const fDia = (f: string) => (f && f.length >= 10 ? f.slice(8, 10) + "/" + f.slice(5, 7) : "");
const QUE: Record<string, [string, string, string]> = { // [emoji, singular, plural]
  bitacora: ["📒", "la bitácora", "{n} bitácoras"],
  jornales: ["👷", "jornales", "jornales ({n} cargas)"],
  cierres: ["🔒", "un cierre de caja", "{n} cierres de caja"],
  movimientos: ["💵", "un movimiento", "{n} movimientos"],
};
const VISTA: Record<string, string> = { bitacora: "bitacora", jornales: "jornales", cierres: "cierre", movimientos: "caja" };

function queMov(d: Record<string, any>): string {
  if (d.tipo === "egreso") return "un gasto";
  if (d.tipo === "ingreso") return "un ingreso";
  if (d.tipo === "pase") return "un pase entre cajas";
  if (d.tipo === "cambio") return "un cambio de dólares";
  if (d.tipo === "pagoTarjeta") return "un pago de tarjeta";
  return "un movimiento";
}
function detalleNov(n: any): string {
  const d = (n.data || {}) as Record<string, any>;
  const obra = n.obra_nombre || "";
  const p: string[] = [];
  if (n.tabla === "bitacora") {
    if (obra) p.push(obra);
    if (d.fecha) p.push(fDia(d.fecha) + (d.hasta && d.hasta > d.fecha ? " al " + fDia(d.hasta) : ""));
    if (d.trabajo === "si") p.push("se trabajó");
    else if (d.trabajo === "no") p.push("no se trabajó" + (d.motivo ? ": " + d.motivo : ""));
    else if (d.trabajo) p.push("trabajo parcial" + (d.motivo ? ": " + d.motivo : ""));
  } else if (n.tabla === "jornales") {
    if (obra) p.push(obra);
    if (d.fecha) p.push(fDia(d.fecha));
    if (d.cantidad) p.push(d.cantidad + " jornal" + (Number(d.cantidad) === 1 ? "" : "es"));
  } else if (n.tabla === "cierres") {
    if (d.caja) p.push("Caja " + d.caja);
    if (d.fecha) p.push(fDia(d.fecha));
  } else {
    p.push(d.moneda === "USD" ? "US$ " + (Number(d.usd) || 0).toLocaleString("es-AR") : plata(d.monto));
    const txt = d.detalle || d.categoria;
    if (txt) p.push(String(txt).slice(0, 60));
    if (d.tipo === "pase" && d.cajaDestino) p.push((d.caja || "") + " → " + d.cajaDestino);
    else if (obra) p.push(obra);
    else if (d.caja) p.push("Caja " + d.caja);
  }
  return p.join(" · ");
}
function tituloNov(g: any[]): string {
  const n = g[0];
  const q = QUE[n.tabla] || QUE.movimientos;
  const quien = n.actor_nombre || "Alguien";
  const verbo = n.accion === "baja" ? "borró" : n.accion === "cambio" ? "corrigió" : (n.tabla === "cierres" ? "hizo" : "cargó");
  const emo = n.accion === "baja" ? "🗑️" : n.accion === "cambio" ? "✏️" : q[0];
  const que = g.length > 1 ? q[2].replace("{n}", String(g.length)) : (n.tabla === "movimientos" ? queMov(n.data || {}) : q[1]);
  return emo + " " + quien + " " + verbo + " " + que;
}

async function enviarNovedades(db: any): Promise<number> {
  const { data: nov } = await db.from("novedades").update({ enviada: true }).eq("enviada", false).select("*");
  if (!nov || !nov.length) return 0;
  const recientes = nov.filter((n: any) => Date.now() - new Date(n.ts).getTime() < 2 * 3600e3);
  if (!recientes.length) return 0;
  const [{ data: subs }, { data: perfiles }, { data: vistas }] = await Promise.all([
    db.from("push_subs").select("id,user_id,sub"),
    db.from("perfiles").select("id,rol,nombre,usuario"),
    db.from("novedades_vistas").select("user_id,celular"),
  ]);
  if (!subs || !subs.length) return 0;
  const sinCel = new Set((vistas || []).filter((v: any) => v.celular === false).map((v: any) => v.user_id));
  // las novedades le llegan solo a Tami
  const esTami = (p: any) => p.usuario === "tami"; // solo Tami (la creadora) recibe las novedades
  const admins = (perfiles || []).filter((p: any) => p.rol === "admin" && esTami(p) && !sinCel.has(p.id)).map((p: any) => p.id);
  // agrupar: misma persona, mismo tipo, misma acción y misma obra
  const grupos = new Map<string, any[]>();
  for (const n of recientes) {
    const k = [n.actor, n.tabla, n.accion, n.obra || ""].join("|");
    if (!grupos.has(k)) grupos.set(k, []);
    grupos.get(k)!.push(n);
  }
  let enviados = 0;
  for (const g of grupos.values()) {
    const n = g[0];
    const msg = {
      title: tituloNov(g),
      body: g.length > 1 ? (n.obra_nombre || "") : detalleNov(n),
      tag: "nov-" + n.actor + "-" + n.tabla,
      url: "./#" + (VISTA[n.tabla] || "portada"),
    };
    for (const uid of admins) {
      if (uid === n.actor) continue;
      for (const s of subs.filter((x: any) => x.user_id === uid)) {
        try { await webpush.sendNotification(s.sub, JSON.stringify(msg)); enviados++; }
        catch (e: any) { if (e && (e.statusCode === 404 || e.statusCode === 410)) await db.from("push_subs").delete().eq("id", s.id); }
      }
    }
  }
  await db.from("novedades").delete().lt("ts", new Date(Date.now() - 60 * 864e5).toISOString());
  return enviados;
}
