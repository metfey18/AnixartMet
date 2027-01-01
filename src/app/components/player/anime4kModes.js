import {
    ModeA,
    ModeBB,
    ModeB,
    DoG,
    BilateralMean,
    CNNM,
    CNNSoftM,
    CNNSoftVL,
    CNNVL,
    CNNUL,
    CNNx2M,
    CNNx2VL,
    DenoiseCNNx2VL,
    GANx3L,
    GANx4UUL,
    GANUUL,
    ModeAA,
    ModeCA,
    CNNx2UL,
    ModeC,
} from "anime4k-webgpu";

const PRESET_CLASSES = new Set([ModeA, ModeB, ModeC, ModeAA, ModeBB, ModeCA]);

export function isPresetClass(PipelineClass) {
    return PRESET_CLASSES.has(PipelineClass);
}

export const upscaleModeMap = {
    0: DoG,
    1: BilateralMean,
    2: CNNM,
    3: CNNSoftM,
    4: CNNSoftVL,
    5: CNNVL,
    6: CNNUL,
    7: GANUUL,
    8: CNNx2M,
    9: CNNx2VL,
    10: DenoiseCNNx2VL,
    11: CNNx2UL,
    12: GANx3L,
    13: GANx4UUL,
    14: ModeA,
    15: ModeB,
    16: ModeC,
    17: ModeAA,
    18: ModeBB,
    19: ModeCA,
};

// Composite multi-stage pipelines tuned for 480p/720p streaming anime (Kodik/Libria)
export function resolveUpscaleStages(mode, customPipeline) {
    const m = Number(mode);
    let classes;
    switch (m) {
        case 20: // Ultra 720p -> 4K: CNNx2UL + GANUUL restore
            classes = [CNNx2UL, GANUUL];
            break;
        case 21: // Cinema Clean: Bilateral denoise + ModeA+A
            classes = [BilateralMean, ModeAA];
            break;
        case 22: // Denoise + Restore: Bilateral + CNNUL
            classes = [BilateralMean, CNNUL];
            break;
        case 23: // CAS + Deband + Catmull-Rom Only (ultra-fast)
            classes = [];
            break;
        case 24: // Full HD Pro: DenoiseCNNx2VL + CNNUL (crisp 720p -> 1080p/1440p without plastic look)
            classes = [DenoiseCNNx2VL, CNNUL];
            break;
        case 25: // Bluray Clean: CNNSoftM + ModeA+A (native 1080p polish)
            classes = [CNNSoftM, ModeAA];
            break;
        case 26: // Remaster Pro: DenoiseCNNx2VL + GANUUL (720p Kodik -> crisp Blu-ray remaster)
            classes = [DenoiseCNNx2VL, GANUUL];
            break;
        case 27: // Dark Anime / Night: BilateralMean + CNNUL (anti-banding + chroma cleanup)
            classes = [BilateralMean, CNNUL];
            break;
        case 99: { // Custom 3-stage user preset
            classes = [];
            for (const step of [customPipeline?.stage1, customPipeline?.stage2, customPipeline?.stage3]) {
                if (step !== null && step !== undefined && step !== "" && Number(step) !== -1) {
                    const cls = upscaleModeMap[Number(step)];
                    if (cls) classes.push(cls);
                }
            }
            break;
        }
        default: {
            classes = [upscaleModeMap[m] || ModeB];
            break;
        }
    }
    return classes.map((PipelineClass) => ({
        PipelineClass,
        isPreset: PRESET_CLASSES.has(PipelineClass),
    }));
}
