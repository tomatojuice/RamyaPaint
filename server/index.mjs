import { serve } from "./runtime.mjs";
import express from "express";
import pg from "pg";
import { initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { storage } from "./storage.mjs";
import { fileURLToPath } from "node:url";
initializeApp();
const db = new pg.Pool({ connectionString: process.env.DATABASE_URL });
const allowed = new Set(
	(process.env.ALLOWED_UIDS || "").split(",").filter(Boolean),
);
const app = express();
app.disable("x-powered-by");
app.use("/backup", async (req, res, next) => {
	res.set("Cache-Control", "no-store");
	try {
		const user = await getAuth().verifyIdToken(
			(req.headers.authorization || "").replace(/^Bearer /, ""),
			true,
		);
		if (!user.email || !user.email_verified) return res.sendStatus(403);
		if (!allowed.has("*") && !allowed.has(user.uid)) return res.sendStatus(403);
		res.locals.uid = user.uid;
		next();
	} catch {
		return res.sendStatus(401);
	}
});
const { router, cleanup } = await storage(
	db,
	process.env.PAINT_STORAGE || "/paint/uploads",
);
app.use("/backup", router);
await serve(
	app,
	db,
	cleanup,
	fileURLToPath(new URL("../dist/", import.meta.url)),
);
