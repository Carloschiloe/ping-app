"""Arma el video del modo conducir para Google Play a partir de la grabación cruda.

Uso: python armar_video.py  (necesita ffmpeg). Entrada: ../crudas/video-modo-conducir-grabacion.mp4 (grabación
completa del 12-12-2026). Salida: ../video-modo-conducir-final.mp4, sin sonido y con textos.
El teléfono no deja grabar el sonido de Vorian, por eso los textos cuentan lo que dice.
"""
import pathlib
import subprocess

AQUI = pathlib.Path(__file__).resolve().parent
ENTRADA = AQUI.parent / "crudas" / "video-modo-conducir-grabacion.mp4"
SALIDA = AQUI.parent / "video-modo-conducir-final.mp4"
FUENTE = "C\\:/Windows/Fonts/segoeuib.ttf"

# (desde, hasta, texto) en segundos de la grabación cruda
TRAMOS = [
    (30, 42, "1. La persona enciende el modo conducir"),
    (42, 50, "2. Vorian confirma en voz alta"),
    (50, 55, "3. Aviso permanente mientras escucha"),
    (55, 62, "4. Se bloquea la pantalla"),
    (67, 76, "5. Llega un mensaje de Emi"),
    (None, 9, "6. Con la pantalla bloqueada, Vorian\nanuncia el mensaje en voz alta y la\npersona responde hablando.\n(El teléfono no graba ese sonido.)"),
    (121, 129, "7. La persona desbloquea el teléfono"),
    (129, 131, "8. Termina el modo desde el aviso"),
    (131, 135, "9. Modo conducir apagado: deja de escuchar"),
]


def main() -> None:
    partes = []
    for i, (a, b, texto) in enumerate(TRAMOS):
        txt = AQUI / f"_t{i}.txt"
        txt.write_text(texto, encoding="utf-8")
        ruta = str(txt).replace("\\", "/").replace(":", "\\:")
        origen = (f"color=c=0x0b1530:s=720x1600:r=30:d={b}" if a is None
                  else f"[0:v]trim={a}:{b},setpts=PTS-STARTPTS,scale=720:1600,fps=30")
        y = "(h-text_h)/2" if a is None else "h-text_h-230"
        partes.append(
            f"{origen},"
            f"drawtext=fontfile='{FUENTE}':textfile='{ruta}':fontsize=30:fontcolor=white:"
            f"line_spacing=8:box=1:boxcolor=0x1e3a6e@0.85:boxborderw=22:"
            f"x=(w-text_w)/2:y={y}[v{i}]"
        )
    union = "".join(f"[v{i}]" for i in range(len(TRAMOS)))
    filtro = ";".join(partes) + f";{union}concat=n={len(TRAMOS)}:v=1:a=0[out]"
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(ENTRADA), "-filter_complex", filtro,
                    "-map", "[out]", "-c:v", "libx264", "-crf", "21", "-pix_fmt", "yuv420p",
                    "-movflags", "+faststart", str(SALIDA)], check=True)
    for t in AQUI.glob("_t*.txt"):
        t.unlink()
    print("listo", SALIDA)


if __name__ == "__main__":
    main()
