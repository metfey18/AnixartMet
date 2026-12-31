const displayShader = `
    struct Params {
        texSize: vec2f,
        viewSize: vec2f,
        sharpen: f32,
        vibrance: f32,
        pad0: f32,
        pad1: f32,
    };

    @vertex fn vertex(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
        let points = array(vec2f(-1, -1), vec2f(3, -1), vec2f(-1, 3));
        return vec4f(points[i], 0, 1);
    }

    @group(0) @binding(0) var frameSampler: sampler;
    @group(0) @binding(1) var frameTexture: texture_2d<f32>;
    @group(0) @binding(2) var<uniform> params: Params;

    @fragment fn fragment(@builtin(position) pixel: vec4f) -> @location(0) vec4f {
        let uv = pixel.xy / params.viewSize;
        var color = textureSampleLevel(frameTexture, frameSampler, uv, 0.0).rgb;

        // AMD FidelityFX-style Contrast Adaptive Sharpening (no ringing halos)
        if (params.sharpen > 0.001) {
            let px = 1.0 / params.texSize;
            let b = textureSampleLevel(frameTexture, frameSampler, clamp(uv + vec2f(0.0, -px.y), vec2f(0.0), vec2f(1.0)), 0.0).rgb;
            let d = textureSampleLevel(frameTexture, frameSampler, clamp(uv + vec2f(-px.x, 0.0), vec2f(0.0), vec2f(1.0)), 0.0).rgb;
            let f = textureSampleLevel(frameTexture, frameSampler, clamp(uv + vec2f(px.x, 0.0), vec2f(0.0), vec2f(1.0)), 0.0).rgb;
            let h = textureSampleLevel(frameTexture, frameSampler, clamp(uv + vec2f(0.0, px.y), vec2f(0.0), vec2f(1.0)), 0.0).rgb;

            let mn = min(min(min(d, color), min(f, b)), h);
            let mx = max(max(max(d, color), max(f, b)), h);
            let amp = clamp(min(mn, vec3f(2.0) - mx) / max(mx, vec3f(0.0001)), vec3f(0.0), vec3f(1.0));
            let w = sqrt(amp) * (-0.2 * clamp(params.sharpen, 0.0, 1.0));
            let rcpW = 1.0 / (vec3f(1.0) + 4.0 * w);
            color = clamp(((b + d + f + h) * w + color) * rcpW, vec3f(0.0), vec3f(1.0));
        }

        // Gentle Vibrance boost for washed-out compressed streams
        if (params.vibrance > 0.001) {
            let luma = dot(color, vec3f(0.2126, 0.7152, 0.0722));
            let sat = max(color.r, max(color.g, color.b)) - min(color.r, min(color.g, color.b));
            let boost = clamp(params.vibrance, 0.0, 0.6) * (1.0 - sat);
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

// Upgraded multi-stage Anime4K + AMD CAS + Vibrance WebGPU renderer with live parameter updates.
export async function renderAnime4K(video, canvas, stages, options = {}) {
    const {
        signal,
        onFrame,
        onError,
        sharpness = 0.35,
        vibrance = 0,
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

    // Chain 0..N WebGPU Anime4K passes (0 = ultra-fast AMD CAS only!)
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
        Number(sharpness) || 0,
        Number(vibrance) || 0,
        0,
        0,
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
        ],
    });

    function drawFrame() {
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

    function updateAdjustments({ sharpness: nextSharp, vibrance: nextVib }) {
        if (signal.aborted) return;
        if (typeof nextSharp === "number") uniformData[4] = Math.max(0, Math.min(1, nextSharp));
        if (typeof nextVib === "number") uniformData[5] = Math.max(0, Math.min(0.6, nextVib));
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
    callbackId = video.requestVideoFrameCallback(nextFrame);
    return { updateAdjustments, targetDimensions };
}
