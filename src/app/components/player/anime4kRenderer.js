const displayShader = `
    struct Params {
        texSize: vec2f,
        viewSize: vec2f,
        sharpen: f32,
        vibrance: f32,
        deband: f32,
        dehalo: f32,
        lineDarken: f32,
        clarity: f32,
        chromaDenoise: f32,
        compareSplit: f32,
    };

    @vertex fn vertex(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
        let points = array(vec2f(-1, -1), vec2f(3, -1), vec2f(-1, 3));
        return vec4f(points[i], 0, 1);
    }

    @group(0) @binding(0) var frameSampler: sampler;
    @group(0) @binding(1) var frameTexture: texture_2d<f32>;
    @group(0) @binding(2) var<uniform> params: Params;
    @group(0) @binding(3) var rawTexture: texture_2d<f32>;

    fn sampleClamped(uv: vec2f) -> vec3f {
        return textureSampleLevel(frameTexture, frameSampler, clamp(uv, vec2f(0.0), vec2f(1.0)), 0.0).rgb;
    }

    fn luma709(c: vec3f) -> f32 {
        return dot(c, vec3f(0.2126, 0.7152, 0.0722));
    }

    fn rgbToYCbCr(c: vec3f) -> vec3f {
        let y = luma709(c);
        let cb = (c.b - y) * 0.53896;
        let cr = (c.r - y) * 0.63500;
        return vec3f(y, cb, cr);
    }

    fn yCbCrToRgb(ycc: vec3f) -> vec3f {
        let r = ycc.x + ycc.z * 1.57480;
        let b = ycc.x + ycc.y * 1.85560;
        let g = (ycc.x - 0.2126 * r - 0.0722 * b) / 0.7152;
        return clamp(vec3f(r, g, b), vec3f(0.0), vec3f(1.0));
    }

    // Full 4x4 Catmull-Rom bicubic resampling using 9 bilinear-grouped taps (keeps diagonal ink & kanji razor sharp)
    fn sampleCatmullRom(uv: vec2f, texSize: vec2f) -> vec3f {
        let samplePos = uv * texSize;
        let texPos1 = floor(samplePos - 0.5) + 0.5;
        let f = samplePos - texPos1;

        let w0 = f * (-0.5 + f * (1.0 - 0.5 * f));
        let w1 = 1.0 + f * f * (-2.5 + 1.5 * f);
        let w2 = f * (0.5 + f * (2.0 - 1.5 * f));
        let w3 = f * f * (-0.5 + 0.5 * f);

        let w12 = w1 + w2;
        let offset12 = w2 / max(w12, vec2f(0.0001));

        let texPos0 = (texPos1 - 1.0) / texSize;
        let texPos3 = (texPos1 + 2.0) / texSize;
        let texPos12 = (texPos1 + offset12) / texSize;

        var result = vec3f(0.0);
        result += sampleClamped(vec2f(texPos0.x, texPos0.y))   * (w0.x  * w0.y);
        result += sampleClamped(vec2f(texPos12.x, texPos0.y))  * (w12.x * w0.y);
        result += sampleClamped(vec2f(texPos3.x, texPos0.y))   * (w3.x  * w0.y);

        result += sampleClamped(vec2f(texPos0.x, texPos12.y))  * (w0.x  * w12.y);
        result += sampleClamped(vec2f(texPos12.x, texPos12.y)) * (w12.x * w12.y);
        result += sampleClamped(vec2f(texPos3.x, texPos12.y))  * (w3.x  * w12.y);

        result += sampleClamped(vec2f(texPos0.x, texPos3.y))   * (w0.x  * w3.y);
        result += sampleClamped(vec2f(texPos12.x, texPos3.y))  * (w12.x * w3.y);
        result += sampleClamped(vec2f(texPos3.x, texPos3.y))   * (w3.x  * w3.y);

        return clamp(result, vec3f(0.0), vec3f(1.0));
    }

    // Interleaved Gradient Noise (Jorge Jimenez) for subtle anti-banding dithering
    fn ign(p: vec2f) -> f32 {
        return fract(52.9829189 * fract(dot(p, vec2f(0.06711056, 0.00583715))));
    }

    fn maxChannelDiff(a: vec3f, b: vec3f) -> f32 {
        let d = abs(a - b);
        return max(d.r, max(d.g, d.b));
    }

    @fragment fn fragment(@builtin(position) pixel: vec4f) -> @location(0) vec4f {
        let uv = pixel.xy / params.viewSize;
        let px = 1.0 / params.texSize;

        // Interactive Before / After live split-screen compare (left = original raw frame, right = enhanced)
        if (params.compareSplit > 0.001) {
            let splitDist = abs(uv.x - params.compareSplit) * params.viewSize.x;
            if (splitDist < 1.2) {
                return vec4f(1.0, 1.0, 1.0, 1.0);
            }
            if (splitDist < 2.6) {
                return vec4f(0.06, 0.06, 0.09, 1.0);
            }
            if (uv.x < params.compareSplit) {
                let raw = textureSampleLevel(rawTexture, frameSampler, clamp(uv, vec2f(0.0), vec2f(1.0)), 0.0).rgb;
                return vec4f(raw, 1.0);
            }
        }

        let resDiff = abs(params.texSize.x - params.viewSize.x) + abs(params.texSize.y - params.viewSize.y);
        let centerRaw = sampleClamped(uv);
        var color = select(centerRaw, sampleCatmullRom(uv, params.texSize), resDiff > 2.0);

        // 1. Luma-guided bilateral chroma denoising (cleans blocky 4:2:0 color bleed while protecting colored text/lines)
        if (params.chromaDenoise > 0.001) {
            let cd = clamp(params.chromaDenoise, 0.0, 1.0);
            let cYcc = rgbToYCbCr(color);
            let rStep = px * (1.1 + 1.3 * cd);
            let y1 = rgbToYCbCr(sampleClamped(uv + vec2f(rStep.x, 0.0)));
            let y2 = rgbToYCbCr(sampleClamped(uv + vec2f(-rStep.x, 0.0)));
            let y3 = rgbToYCbCr(sampleClamped(uv + vec2f(0.0, rStep.y)));
            let y4 = rgbToYCbCr(sampleClamped(uv + vec2f(0.0, -rStep.y)));
            let sigma = 0.048 + 0.038 * cd;
            let w1 = exp(-pow((y1.x - cYcc.x) / sigma, 2.0));
            let w2 = exp(-pow((y2.x - cYcc.x) / sigma, 2.0));
            let w3 = exp(-pow((y3.x - cYcc.x) / sigma, 2.0));
            let w4 = exp(-pow((y4.x - cYcc.x) / sigma, 2.0));
            let wSum = 1.0 + w1 + w2 + w3 + w4;
            let avgCb = (cYcc.y + y1.y * w1 + y2.y * w2 + y3.y * w3 + y4.y * w4) / wSum;
            let avgCr = (cYcc.z + y1.z * w1 + y2.z * w2 + y3.z * w3 + y4.z * w4) / wSum;
            let denoised = yCbCrToRgb(vec3f(cYcc.x, avgCb, avgCr));
            color = mix(color, denoised, cd * 0.85);
        }

        // 2. Edge-preserving radial debanding (checks pairwise max diff so thin hair strands & kanji are never smeared)
        if (params.deband > 0.001) {
            let db = clamp(params.deband, 0.0, 1.0);
            let n = ign(pixel.xy);
            let angle = n * 6.2831853;
            let radius = (3.5 + 9.5 * db) * (0.45 + 0.55 * ign(pixel.yx + vec2f(17.0, 29.0)));
            let dir = vec2f(cos(angle), sin(angle)) * px * radius;
            let dirOrtho = vec2f(-dir.y, dir.x);

            let s1 = sampleClamped(uv + dir);
            let s2 = sampleClamped(uv - dir);
            let s3 = sampleClamped(uv + dirOrtho);
            let s4 = sampleClamped(uv - dirOrtho);
            let avg = (s1 + s2 + s3 + s4) * 0.25;

            let threshold = 0.011 + 0.036 * db;
            let maxPairDiff = max(
                max(maxChannelDiff(color, s1), maxChannelDiff(color, s2)),
                max(maxChannelDiff(color, s3), maxChannelDiff(color, s4))
            );
            let blend = 1.0 - smoothstep(threshold * 0.4, threshold, maxPairDiff);
            color = mix(color, avg, blend * (0.65 + 0.35 * db));
            let dither = (n - 0.5) * (0.0034 * db);
            color = clamp(color + vec3f(dither), vec3f(0.0), vec3f(1.0));
        }

        // 3. Clean 3x3 neighborhood pass: Midtone Clarity -> Luma-only AMD RCAS + Anti-Ring De-Halo -> Directional Thin-Line Darkening
        let need3x3 = params.sharpen > 0.001 || params.dehalo > 0.001 || params.lineDarken > 0.001 || params.clarity > 0.001;
        if (need3x3) {
            let tl = sampleClamped(uv + vec2f(-px.x, -px.y));
            let t  = sampleClamped(uv + vec2f(0.0, -px.y));
            let tr = sampleClamped(uv + vec2f(px.x, -px.y));
            let l  = sampleClamped(uv + vec2f(-px.x, 0.0));
            let r  = sampleClamped(uv + vec2f(px.x, 0.0));
            let bl = sampleClamped(uv + vec2f(-px.x, px.y));
            let b  = sampleClamped(uv + vec2f(0.0, px.y));
            let br = sampleClamped(uv + vec2f(px.x, px.y));

            let cY  = luma709(color);
            let tlY = luma709(tl);
            let tY  = luma709(t);
            let trY = luma709(tr);
            let lY  = luma709(l);
            let rY  = luma709(r);
            let blY = luma709(bl);
            let bY  = luma709(b);
            let brY = luma709(br);

            let crossMinY = min(min(min(lY, cY), min(rY, tY)), bY);
            let crossMaxY = max(max(max(lY, cY), max(rY, tY)), bY);
            let fullMinY = min(crossMinY, min(min(tlY, trY), min(blY, brY)));
            let fullMaxY = max(crossMaxY, max(max(tlY, trY), max(blY, brY)));
            let fullMin = min(min(min(min(l, color), min(r, t)), b), min(min(tl, tr), min(bl, br)));
            let fullMax = max(max(max(max(l, color), max(r, t)), b), max(max(tl, tr), max(bl, br)));

            var targetY = cY;

            // 3a. Luma fine-detail micro-contrast (sharpens hair strands, fabric, eyes & text without shifting hues)
            if (params.clarity > 0.001) {
                let cl = clamp(params.clarity, 0.0, 1.0);
                let gaussY = (tlY + trY + blY + brY) * 0.0625 + (tY + lY + rY + bY) * 0.125 + cY * 0.25;
                let detailY = cY - gaussY;
                let midWeight = 0.25 + 3.0 * cY * (1.0 - cY);
                targetY = clamp(targetY + detailY * (0.72 * cl * midWeight), 0.0, 1.0);
            }

            // 3b. Luma-only AMD FidelityFX RCAS sharpening (crisp monochrome edges & kanji, zero color fringing)
            if (params.sharpen > 0.001) {
                let s = clamp(params.sharpen, 0.0, 1.0);
                let amp = clamp(min(crossMinY, 2.0 - crossMaxY) / max(crossMaxY, 0.0001), 0.0, 1.0);
                let peak = -1.0 / mix(9.5, 2.8, s);
                let w = sqrt(amp) * peak;
                let rcpW = 1.0 / (1.0 + 4.0 * w);
                let rcasY = clamp(((tY + lY + rY + bY) * w + cY) * rcpW, 0.0, 1.0);
                targetY = targetY + (rcasY - cY);
            }

            // Anti-ringing De-Halo clamp against full 3x3 luma neighborhood
            if (params.sharpen > 0.001 || params.clarity > 0.001 || params.dehalo > 0.001) {
                let dh = clamp(params.dehalo, 0.0, 1.0);
                let margin = mix(0.045, 0.002, dh);
                targetY = clamp(targetY, max(fullMinY - margin, 0.0), min(fullMaxY + margin, 1.0));
            }

            // 3c. Directional opposing-pair Thin-Line Darkening (deepens 1px hair, ink & text outlines without edge halos)
            if (params.lineDarken > 0.001) {
                let ld = clamp(params.lineDarken, 0.0, 1.0);
                let ridgeH  = min(lY, rY) - cY;
                let ridgeV  = min(tY, bY) - cY;
                let ridgeD1 = min(tlY, brY) - cY;
                let ridgeD2 = min(trY, blY) - cY;
                let valley = max(max(ridgeH, ridgeV), max(ridgeD1, ridgeD2));
                let lineMask = smoothstep(0.015, 0.11, valley) * smoothstep(0.03, 0.22, cY + valley);
                targetY = clamp(targetY * (1.0 - lineMask * (0.48 * ld)), 0.0, 1.0);
            }

            color = clamp(color + vec3f(targetY - cY), vec3f(0.0), vec3f(1.0));

            if (params.sharpen <= 0.001 && params.dehalo > 0.001) {
                let dh = clamp(params.dehalo, 0.0, 1.0);
                color = mix(color, clamp(color, fullMin, fullMax), dh * 0.8);
            }
        }

        // 4. Skin-tone-safe Vibrance boost (vivid skies & backgrounds without orange faces)
        if (params.vibrance > 0.001) {
            let luma = luma709(color);
            let sat = max(color.r, max(color.g, color.b)) - min(color.r, min(color.g, color.b));
            let skinLikely = clamp((color.r - color.b) * 2.2, 0.0, 1.0) *
                             clamp((color.r - color.g) * 3.0 + 0.5, 0.0, 1.0) *
                             clamp(1.0 - abs(color.g - color.b - 0.14) * 3.0, 0.0, 1.0);
            let skinProtect = mix(1.0, 0.42, skinLikely);
            let boost = clamp(params.vibrance, 0.0, 0.6) * (1.0 - sat) * skinProtect;
            color = clamp(mix(vec3f(luma), color, 1.0 + boost), vec3f(0.0), vec3f(1.0));
        }

        return vec4f(color, 1.0);
    }
`;

export function computeTargetDimensions(nativeW, nativeH, targetRes = "auto") {
    const aspect = nativeH > 0 ? nativeW / nativeH : 16 / 9;
    let maxH;
    switch (String(targetRes)) {
        case "native":
            return { width: nativeW, height: nativeH };
        case "1080":
            maxH = 1080;
            break;
        case "1440":
            maxH = 1440;
            break;
        case "2160":
            maxH = 2160;
            break;
        default: { // "auto": match physical monitor resolution (HiDPI-aware), capped at 4K
            const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
            maxH = Math.round(Math.min(2160, Math.max(nativeH, screen.height * dpr)));
            break;
        }
    }
    const targetH = Math.max(nativeH, maxH);
    const targetW = Math.min(3840, Math.round(targetH * aspect));
    const clampedH = Math.min(2160, Math.round(targetW / aspect));
    return {
        width: Math.max(2, targetW & ~1),
        height: Math.max(2, clampedH & ~1),
    };
}

// AnixartMet WebGPU Pro v2 renderer:
// Anime4K multi-stage + Catmull-Rom + Chroma Denoise + Deband + Line Darken + Clarity + RCAS + De-Halo + Skin-safe Vibrance + Before/After split compare.
export async function renderAnime4K(video, canvas, stages, options = {}) {
    const {
        signal,
        onFrame,
        onError,
        onStats,
        sharpness = 0.4,
        vibrance = 0.1,
        deband = 0.35,
        dehalo = 0.55,
        lineDarken = 0.25,
        clarity = 0.15,
        chromaDenoise = 0.35,
        compareSplit = 0,
        targetRes = "auto",
    } = options;

    const adapter = await navigator.gpu?.requestAdapter({ powerPreference: "high-performance" });
    if (signal.aborted) return null;
    if (!adapter) throw new Error("WebGPU adapter unavailable");

    const device = await adapter.requestDevice();
    if (signal.aborted) {
        device.destroy();
        return null;
    }

    let context;
    let callbackId;
    signal.addEventListener("abort", () => {
        if (callbackId !== undefined) video.cancelVideoFrameCallback(callbackId);
        context?.unconfigure();
        device.destroy();
    }, { once: true });

    function reportError(error) {
        if (!signal.aborted) onError?.(error);
    }

    device.lost.then(info => reportError(new Error(info.message || "WebGPU device lost")));
    device.addEventListener("uncapturederror", event => reportError(event.error));

    device.pushErrorScope("validation");

    const nativeDimensions = { width: video.videoWidth, height: video.videoHeight };
    const targetDimensions = computeTargetDimensions(nativeDimensions.width, nativeDimensions.height, targetRes);
    canvas.width = targetDimensions.width;
    canvas.height = targetDimensions.height;

    const inputTexture = device.createTexture({
        size: [nativeDimensions.width, nativeDimensions.height],
        format: "rgba16float",
        usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST |
            GPUTextureUsage.RENDER_ATTACHMENT,
    });

    // Chain 0..N WebGPU Anime4K passes (0 = ultra-fast shader-only mode)
    const pipelines = [];
    let currentTex = inputTexture;
    let currentDims = { ...nativeDimensions };
    for (const entry of (Array.isArray(stages) ? stages : [stages]).filter(Boolean)) {
        const PipelineClass = entry.PipelineClass || entry;
        const isPreset = Boolean(entry.isPreset);
        const instance = isPreset
            ? new PipelineClass({
                device,
                inputTexture: currentTex,
                nativeDimensions: currentDims,
                targetDimensions,
            })
            : new PipelineClass({
                device,
                inputTexture: currentTex,
            });
        pipelines.push(instance);
        currentTex = instance.getOutputTexture();
        currentDims = { width: currentTex.width, height: currentTex.height };
    }

    const uniformData = new Float32Array([
        currentTex.width,
        currentTex.height,
        targetDimensions.width,
        targetDimensions.height,
        Math.max(0, Math.min(1, Number(sharpness) || 0)),
        Math.max(0, Math.min(0.6, Number(vibrance) || 0)),
        Math.max(0, Math.min(1, Number(deband) || 0)),
        Math.max(0, Math.min(1, Number(dehalo) || 0)),
        Math.max(0, Math.min(1, Number(lineDarken) || 0)),
        Math.max(0, Math.min(1, Number(clarity) || 0)),
        Math.max(0, Math.min(1, Number(chromaDenoise) || 0)),
        Math.max(0, Math.min(0.95, Number(compareSplit) || 0)),
    ]);
    const uniformBuffer = device.createBuffer({
        size: uniformData.byteLength,
        usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    });
    device.queue.writeBuffer(uniformBuffer, 0, uniformData);

    const shader = device.createShaderModule({ code: displayShader });
    context = canvas.getContext("webgpu");
    if (!context) throw new Error("WebGPU canvas unavailable");
    const format = navigator.gpu.getPreferredCanvasFormat();
    context.configure({ device, format, alphaMode: "opaque" });

    const output = device.createRenderPipeline({
        layout: "auto",
        vertex: { module: shader, entryPoint: "vertex" },
        fragment: { module: shader, entryPoint: "fragment", targets: [{ format }] },
    });
    const bindings = device.createBindGroup({
        layout: output.getBindGroupLayout(0),
        entries: [
            { binding: 0, resource: device.createSampler({ magFilter: "linear", minFilter: "linear" }) },
            { binding: 1, resource: currentTex.createView() },
            { binding: 2, resource: { buffer: uniformBuffer } },
            { binding: 3, resource: inputTexture.createView() },
        ],
    });

    let frameCounter = 0;
    let avgMs = 0;
    function drawFrame() {
        const t0 = onStats ? performance.now() : 0;
        device.queue.copyExternalImageToTexture(
            { source: video },
            { texture: inputTexture },
            [nativeDimensions.width, nativeDimensions.height],
        );
        const encoder = device.createCommandEncoder();
        for (const p of pipelines) p.pass(encoder);
        const pass = encoder.beginRenderPass({
            colorAttachments: [{
                view: context.getCurrentTexture().createView(),
                loadOp: "clear",
                clearValue: { r: 0, g: 0, b: 0, a: 1 },
                storeOp: "store",
            }],
        });
        pass.setPipeline(output);
        pass.setBindGroup(0, bindings);
        pass.draw(3);
        pass.end();
        device.queue.submit([encoder.finish()]);

        if (onStats) {
            const dt = performance.now() - t0;
            avgMs = avgMs === 0 ? dt : avgMs * 0.88 + dt * 0.12;
            frameCounter++;
            if (frameCounter % 24 === 0) {
                onStats({
                    native: nativeDimensions,
                    target: targetDimensions,
                    frameMs: Math.round(avgMs * 10) / 10,
                });
            }
        }
    }

    function nextFrame() {
        if (signal.aborted) return;
        try {
            if (video.readyState >= video.HAVE_CURRENT_DATA) drawFrame();
            callbackId = video.requestVideoFrameCallback(nextFrame);
        } catch (error) {
            reportError(error);
        }
    }

    function updateAdjustments(patch = {}) {
        if (signal.aborted) return;
        if (typeof patch.sharpness === "number") uniformData[4] = Math.max(0, Math.min(1, patch.sharpness));
        if (typeof patch.vibrance === "number") uniformData[5] = Math.max(0, Math.min(0.6, patch.vibrance));
        if (typeof patch.deband === "number") uniformData[6] = Math.max(0, Math.min(1, patch.deband));
        if (typeof patch.dehalo === "number") uniformData[7] = Math.max(0, Math.min(1, patch.dehalo));
        if (typeof patch.lineDarken === "number") uniformData[8] = Math.max(0, Math.min(1, patch.lineDarken));
        if (typeof patch.clarity === "number") uniformData[9] = Math.max(0, Math.min(1, patch.clarity));
        if (typeof patch.chromaDenoise === "number") uniformData[10] = Math.max(0, Math.min(1, patch.chromaDenoise));
        if (typeof patch.compareSplit === "number") uniformData[11] = Math.max(0, Math.min(0.95, patch.compareSplit));
        device.queue.writeBuffer(uniformBuffer, 0, uniformData);
        if (video.paused && video.readyState >= video.HAVE_CURRENT_DATA) {
            try { drawFrame(); } catch {}
        }
    }

    drawFrame();
    const [error] = await Promise.all([device.popErrorScope(), device.queue.onSubmittedWorkDone()]);
    if (signal.aborted) return null;
    if (error) throw error;
    onFrame?.();
    onStats?.({ native: nativeDimensions, target: targetDimensions, frameMs: 0 });
    callbackId = video.requestVideoFrameCallback(nextFrame);
    return { updateAdjustments, targetDimensions };
}

// Reusable single-frame WebGPU renderer for the interactive Settings preview (0% idle GPU usage).
export async function createAnime4KImageSession(canvas) {
    const adapter = await navigator.gpu?.requestAdapter({ powerPreference: "high-performance" });
    if (!adapter) throw new Error("WebGPU adapter unavailable");
    const device = await adapter.requestDevice();
    const context = canvas.getContext("webgpu");
    if (!context) {
        device.destroy();
        throw new Error("WebGPU canvas unavailable");
    }
    const format = navigator.gpu.getPreferredCanvasFormat();
    context.configure({ device, format, alphaMode: "opaque" });

    const shader = device.createShaderModule({ code: displayShader });
    const output = device.createRenderPipeline({
        layout: "auto",
        vertex: { module: shader, entryPoint: "vertex" },
        fragment: { module: shader, entryPoint: "fragment", targets: [{ format }] },
    });
    const sampler = device.createSampler({ magFilter: "linear", minFilter: "linear" });
    const uniformData = new Float32Array(12);
    const uniformBuffer = device.createBuffer({
        size: uniformData.byteLength,
        usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    });

    let disposed = false;
    let currentKey = "";
    let inputTexture = null;
    let currentTex = null;
    let bindings = null;
    let pipelines = [];
    let nativeDims = { width: 0, height: 0 };
    let targetDims = { width: 0, height: 0 };

    function writeUniforms(adjustments = {}) {
        uniformData[0] = currentTex ? currentTex.width : 1;
        uniformData[1] = currentTex ? currentTex.height : 1;
        uniformData[2] = targetDims.width || 1;
        uniformData[3] = targetDims.height || 1;
        if (typeof adjustments.sharpness === "number") uniformData[4] = Math.max(0, Math.min(1, adjustments.sharpness));
        if (typeof adjustments.vibrance === "number") uniformData[5] = Math.max(0, Math.min(0.6, adjustments.vibrance));
        if (typeof adjustments.deband === "number") uniformData[6] = Math.max(0, Math.min(1, adjustments.deband));
        if (typeof adjustments.dehalo === "number") uniformData[7] = Math.max(0, Math.min(1, adjustments.dehalo));
        if (typeof adjustments.lineDarken === "number") uniformData[8] = Math.max(0, Math.min(1, adjustments.lineDarken));
        if (typeof adjustments.clarity === "number") uniformData[9] = Math.max(0, Math.min(1, adjustments.clarity));
        if (typeof adjustments.chromaDenoise === "number") uniformData[10] = Math.max(0, Math.min(1, adjustments.chromaDenoise));
        if (typeof adjustments.compareSplit === "number") uniformData[11] = Math.max(0, Math.min(0.95, adjustments.compareSplit));
        device.queue.writeBuffer(uniformBuffer, 0, uniformData);
    }

    function submitDraw() {
        if (disposed || !bindings || !inputTexture) return;
        const encoder = device.createCommandEncoder();
        for (const p of pipelines) p.pass(encoder);
        const pass = encoder.beginRenderPass({
            colorAttachments: [{
                view: context.getCurrentTexture().createView(),
                loadOp: "clear",
                clearValue: { r: 0, g: 0, b: 0, a: 1 },
                storeOp: "store",
            }],
        });
        pass.setPipeline(output);
        pass.setBindGroup(0, bindings);
        pass.draw(3);
        pass.end();
        device.queue.submit([encoder.finish()]);
    }

    async function render(bitmap, stages, options = {}, cacheKey = "") {
        if (disposed || !bitmap) return;
        const w = bitmap.width || bitmap.naturalWidth;
        const h = bitmap.height || bitmap.naturalHeight;
        if (!w || !h) return;

        // Preview caps at 1440p max so sliders stay instant even on older GPUs
        const previewRes = options.targetRes === "2160" ? "1440" : (options.targetRes || "1440");
        const desiredTarget = computeTargetDimensions(w, h, previewRes);
        const key = `${cacheKey}|${w}x${h}|${desiredTarget.width}x${desiredTarget.height}`;

        if (key !== currentKey) {
            nativeDims = { width: w, height: h };
            targetDims = desiredTarget;
            canvas.width = targetDims.width;
            canvas.height = targetDims.height;

            if (inputTexture) inputTexture.destroy();
            inputTexture = device.createTexture({
                size: [w, h],
                format: "rgba16float",
                usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT,
            });
            device.queue.copyExternalImageToTexture({ source: bitmap }, { texture: inputTexture }, [w, h]);

            pipelines = [];
            let tex = inputTexture;
            let curDims = { ...nativeDims };
            for (const entry of (Array.isArray(stages) ? stages : [stages]).filter(Boolean)) {
                const PipelineClass = entry.PipelineClass || entry;
                const isPreset = Boolean(entry.isPreset);
                const instance = isPreset
                    ? new PipelineClass({ device, inputTexture: tex, nativeDimensions: curDims, targetDimensions: targetDims })
                    : new PipelineClass({ device, inputTexture: tex });
                pipelines.push(instance);
                tex = instance.getOutputTexture();
                curDims = { width: tex.width, height: tex.height };
            }
            currentTex = tex;
            bindings = device.createBindGroup({
                layout: output.getBindGroupLayout(0),
                entries: [
                    { binding: 0, resource: sampler },
                    { binding: 1, resource: currentTex.createView() },
                    { binding: 2, resource: { buffer: uniformBuffer } },
                    { binding: 3, resource: inputTexture.createView() },
                ],
            });
            currentKey = key;
        }

        writeUniforms(options);
        submitDraw();
    }

    function updateAdjustments(patch = {}) {
        if (disposed || !currentTex) return;
        writeUniforms(patch);
        submitDraw();
    }

    function dispose() {
        if (disposed) return;
        disposed = true;
        try { if (inputTexture) inputTexture.destroy(); } catch {}
        try { context.unconfigure(); } catch {}
        try { device.destroy(); } catch {}
    }

    return { render, updateAdjustments, dispose };
}
