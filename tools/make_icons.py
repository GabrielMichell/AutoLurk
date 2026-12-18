#!/usr/bin/env python3
"""Gera os ícones PNG do AutoLurk (16, 48 e 128 px) só com a biblioteca
padrão do Python — sem instalar nada.

Uso:  python3 tools/make_icons.py
"""
import math
import pathlib
import struct
import zlib

ROOT = pathlib.Path(__file__).resolve().parent.parent


def lerp(a, b, t):
    return tuple(round(a[i] + (b[i] - a[i]) * t) for i in range(3))


def pixel(x, y, size):
    # fundo arredondado em degradê roxo -> rosa -> ciano
    r = size * 0.22
    cx = min(max(x, r), size - r)
    cy = min(max(y, r), size - r)
    if math.hypot(x - cx, y - cy) > r:
        return (0, 0, 0, 0)
    t = (x + y) / (2 * size)
    if t < 0.5:
        rgb = lerp((145, 70, 255), (255, 78, 205), t * 2)
    else:
        rgb = lerp((255, 78, 205), (34, 211, 238), (t - 0.5) * 2)
    # triângulo de play branco
    px, py = x / size, y / size
    if 0.38 <= px <= 0.70:
        half = 0.20 * (1 - (px - 0.38) / 0.32)
        if abs(py - 0.50) <= half:
            rgb = (255, 255, 255)
    # ponto vermelho de "ao vivo" no canto superior direito
    if math.hypot(px - 0.78, py - 0.22) <= 0.11:
        rgb = (233, 25, 22)
    elif math.hypot(px - 0.78, py - 0.22) <= 0.14:
        rgb = (255, 255, 255)
    return (*rgb, 255)


def write_png(path, size):
    raw = b""
    for y in range(size):
        raw += b"\x00" + b"".join(bytes(pixel(x, y, size)) for x in range(size))

    def chunk(tag, data):
        c = struct.pack(">I", len(data)) + tag + data
        return c + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)

    png = (b"\x89PNG\r\n\x1a\n"
           + chunk(b"IHDR", struct.pack(">IIBBBBB", size, size, 8, 6, 0, 0, 0))
           + chunk(b"IDAT", zlib.compress(raw))
           + chunk(b"IEND", b""))
    path.write_bytes(png)


if __name__ == "__main__":
    icons = ROOT / "icons"
    icons.mkdir(exist_ok=True)
    for size in (16, 48, 128):
        write_png(icons / f"icon{size}.png", size)
        print("gerado:", icons / f"icon{size}.png")
