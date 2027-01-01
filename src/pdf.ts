// Fixed-size raster pages only. All PDF syntax is ASCII so offsets are byte offsets.
export async function rasterPDF(
  width: number,
  height: number,
  count: number,
  render: (index: number) => Promise<HTMLCanvasElement>,
) {
  const parts: BlobPart[] = [],
    offsets: number[] = [];
  let size = 0;
  function append(data: string | Blob) {
    parts.push(data);
    size += typeof data === "string" ? data.length : data.size;
  }
  function object(body: string, stream?: Blob) {
    offsets.push(size);
    append(offsets.length + " 0 obj\n" + body + "\n");
    if (stream) {
      append("stream\n");
      append(stream);
      append("\nendstream\n");
    }
    append("endobj\n");
  }
  append("%PDF-1.4\n");
  object("<< /Type /Catalog /Pages 2 0 R >>");
  const kids = Array.from({ length: count }, (_, i) => 3 + i * 3 + " 0 R").join(
    " ",
  );
  object(`<< /Type /Pages /Count ${count} /Kids [${kids}] >>`);
  for (let i = 0; i < count; i++) {
    const n = 3 + i * 3;
    const canvas = await render(i);
    const jpeg = await new Promise<Blob>((ok, fail) =>
      canvas.toBlob(
        (b) => (b?.type === "image/jpeg" ? ok(b) : fail(Error("JPEG"))),
        "image/jpeg",
        0.93,
      ),
    ).finally(() => {
      canvas.width = 0;
    });
    object(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${width} ${height}] /Resources << /XObject << /Photo ${n + 2} 0 R >> >> /Contents ${n + 1} 0 R >>`,
    );
    const draw = new Blob([`q ${width} 0 0 ${height} 0 0 cm /Photo Do Q`]);
    object(`<< /Length ${draw.size} >>`, draw);
    object(
      `<< /Type /XObject /Subtype /Image /Width ${width} /Height ${height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.size} >>`,
      jpeg,
    );
  }
  const start = size,
    total = offsets.length + 1;
  append(`xref\n0 ${total}\n0000000000 65535 f \n`);
  for (const offset of offsets)
    append(String(offset).padStart(10, "0") + " 00000 n \n");
  append(
    `trailer\n<< /Size ${total} /Root 1 0 R >>\nstartxref\n${start}\n%%EOF\n`,
  );
  return new Blob(parts, { type: "application/pdf" });
}
