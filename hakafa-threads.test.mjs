import test from "node:test";
import assert from "node:assert/strict";
import { isSoftwareRenderer, startThreads } from "./hakafa-threads.js";

test("ציור במעבד מזוהה לפי שם המאיץ, וכרטיס מסך רגיל אינו", () => {
    for (const name of [
        "ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero)), SwiftShader driver)",
        "llvmpipe (LLVM 15.0.7, 256 bits)", "ANGLE (Microsoft, Microsoft Basic Render Driver Direct3D11)", "Apple Software Renderer",
    ]) assert.equal(isSoftwareRenderer(name), true, name);
    for (const name of ["ANGLE (Intel, Intel(R) UHD Graphics 620 Direct3D11)", "Adreno (TM) 640", "Apple GPU", "", null]) {
        assert.equal(isSoftwareRenderer(name), false, String(name));
    }
});

test("בלי WebGL, או עם ציור במעבד, אין חוטים", () => {
    assert.equal(startThreads({ getContext: () => null }), null);
    const gl = { RENDERER: 1, getExtension: () => null, getParameter: () => "SwiftShader" };
    assert.equal(startThreads({ getContext: () => gl }), null);
});
