"""Arma las imágenes de la ficha de Google Play (gráfico destacado y capturas con marco).

Uso: python armar.py   (desde cualquier carpeta). Necesita Google Chrome instalado.
"""
import pathlib
import subprocess

AQUI = pathlib.Path(__file__).resolve().parent
IMG = AQUI.parent
CRUDAS = IMG / "crudas"
LOGO = (AQUI.parents[3] / "mobile" / "assets" / "images" / "icon.png").as_uri()
CHROME = r"C:\Program Files\Google\Chrome\Application\chrome.exe"
PERFIL = pathlib.Path(__file__).resolve().parent / "_perfil"

BASE_CSS = """
*{margin:0;padding:0;box-sizing:border-box}
html,body{width:100%;height:100%;overflow:hidden}
body{font-family:'Segoe UI',system-ui,sans-serif;color:#fff;
 background:
  radial-gradient(120% 80% at 15% 10%, rgba(173,198,236,.55), transparent 55%),
  radial-gradient(90% 70% at 90% 95%, rgba(59,130,246,.55), transparent 60%),
  linear-gradient(160deg,#5b6f92 0%,#2a3d63 45%,#13254a 100%);}
.onda{position:absolute;left:-10%;width:120%;border-radius:50%;
 background:linear-gradient(90deg,rgba(255,255,255,.10),rgba(255,255,255,.02));}
"""

DESTACADO = f"""<!doctype html><html><head><meta charset=utf-8><style>{BASE_CSS}
.wrap{{position:relative;width:1024px;height:500px;display:flex;align-items:center;padding:0 70px;gap:46px}}
.logo{{width:220px;height:220px;border-radius:52px;box-shadow:0 20px 60px rgba(5,15,40,.55),0 0 0 1px rgba(255,255,255,.25)}}
h1{{font-size:96px;font-weight:700;letter-spacing:-2px;
 background:linear-gradient(180deg,#ffffff,#c9d4e6);-webkit-background-clip:text;color:transparent}}
p{{font-size:34px;line-height:1.25;color:#dbe6f7;margin-top:6px;max-width:600px}}
.vidrio{{position:absolute;right:40px;bottom:34px;padding:10px 22px;border-radius:999px;font-size:22px;
 background:rgba(255,255,255,.12);border:1px solid rgba(255,255,255,.28);backdrop-filter:blur(8px);color:#eaf1ff}}
</style></head><body>
<div class=onda style="top:300px;height:420px"></div><div class=onda style="top:-260px;height:380px"></div>
<div class=wrap><img class=logo src="{LOGO}"><div><h1>Vorian</h1>
<p>Tu chat con asistente: detecta compromisos y te ayuda a cumplirlos.</p></div></div>
<div class=vidrio>Sin publicidad · Hecho en Chile</div>
</body></html>"""

CAPTURAS = [
    ("chat-emi-propuesta", "Vorian entiende tus chats", "y te propone agendar lo que acuerdas"),
    ("hoy-sofia-10dic", "Tus pendientes, al día", "lo que debes y lo que te deben"),
    ("vor-activo", "Modo conducir", "oye y responde tus mensajes sin tocar el teléfono"),
]


def captura_html(nombre: str, titulo: str, sub: str) -> str:
    foto = (CRUDAS / f"{nombre}.png").as_uri()
    return f"""<!doctype html><html><head><meta charset=utf-8><style>{BASE_CSS}
.t{{position:absolute;top:96px;left:0;right:0;text-align:center;padding:0 60px}}
h1{{font-size:72px;font-weight:700;letter-spacing:-1px;line-height:1.08}}
p{{font-size:40px;color:#dbe6f7;margin-top:18px}}
.tel{{position:absolute;left:50%;top:390px;transform:translateX(-50%);width:760px;height:1506px;
 border-radius:64px;padding:14px;background:linear-gradient(160deg,rgba(255,255,255,.55),rgba(190,205,230,.18));
 box-shadow:0 40px 90px rgba(3,10,30,.6);}}
.tel img{{width:732px;height:1450px;object-fit:cover;object-position:top;border-radius:52px;display:block}}
</style></head><body>
<div class=onda style="top:1200px;height:900px"></div><div class=onda style="top:-500px;height:800px"></div>
<div class=t><h1>{titulo}</h1><p>{sub}</p></div>
<div class=tel><img src="{foto}"></div>
</body></html>"""


def render(html: str, salida: pathlib.Path, ancho: int, alto: int) -> None:
    tmp = AQUI / f"_{salida.stem}.html"
    tmp.write_text(html, encoding="utf-8")
    subprocess.run([CHROME, "--headless=new", "--disable-gpu", "--hide-scrollbars", f"--user-data-dir={PERFIL}",
                    "--allow-file-access-from-files", "--force-device-scale-factor=1",
                    f"--window-size={ancho},{alto}", f"--screenshot={salida}", tmp.as_uri()],
                   check=True, capture_output=True, timeout=90)
    tmp.unlink()


if __name__ == "__main__":
    render(DESTACADO, IMG / "destacado-1024x500.png", 1024, 500)
    for i, (n, t, s) in enumerate(CAPTURAS, 1):
        render(captura_html(n, t, s), IMG / f"captura-{i}-{n}.png", 1080, 1920)
    print("listo")
