const express = require("express");
const { createRemoteJWKSet, jwtVerify } = require("jose");
const { join } = require("path");
const authConfig = require("./auth0_config.json");
const app = express();

if (!authConfig.domain || !authConfig.clientId) {
    throw "Please make sure that auth0_config.json is in place and populated";
}

const JWKS = createRemoteJWKSet(new URL(`https://${authConfig.domain}/.well-known/jwks.json`));

app.use(express.static(join(__dirname, "dist")));

app.get("/auth0_config.json", (req, res) => {
    res.sendFile(join(__dirname, "auth0_config.json"));
});

app.get("/api/test", async (req, res) => {
    const auth = req.headers.authorization;
    if (!auth?.startsWith("Bearer ")) {
        return res.status(401).json({ error: "Missing or invalid Authorization header" });
    }

    try {
        const { payload } = await jwtVerify(auth.slice(7), JWKS, {
            issuer: `https://${authConfig.domain}/`,
            audience: authConfig.audience
        });
        res.json({ ok: true, sub: payload.sub, scope: payload.scope, exp: payload.exp });
    } catch (err) {
        res.status(401).json({ error: err.message });
    }
});

app.get("/", (req, res) => {
    res.sendFile(join(__dirname, "index.html"));
});


process.on("SIGINT", function () {
    process.exit();
});

const port = 8080;

app.listen(port, () => {
    console.log(`------------`)
    console.log(`Auth0 Session Flows Demo listening on port ${port}`)
    console.log(`CMD + CLICK: http://localhost:${port}/`)
    console.log(`------------`)
})

module.exports = app;
