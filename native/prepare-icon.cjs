// Keep the lettering near the 66dp safe zone and extend edge colors to 108dp.
const fs = require("node:fs");
const { PNG } = require("pngjs");
const path = require("node:path");
const dir = path.join(__dirname, "assets");
const src = PNG.sync.read(fs.readFileSync(path.join(dir, "icon.png")));
if (src.width !== src.height) throw Error("icon.png must be square");
const n = src.width,
	pad = Math.round(n * 0.32),
	size = n + 2 * pad;
const out = new PNG({ width: size, height: size });
const clamp = (i) => Math.max(0, Math.min(i - pad, n - 1));
for (let y = 0; y < size; y++)
	for (let x = 0; x < size; x++) {
		const i = 4 * (clamp(y) * n + clamp(x)),
			o = 4 * (y * size + x);
		out.data.writeUInt32BE(src.data.readUInt32BE(i), o);
	}
fs.writeFileSync(path.join(dir, "paint-adaptive.png"), PNG.sync.write(out));
