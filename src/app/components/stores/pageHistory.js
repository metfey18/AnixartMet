import { writable } from "svelte/store";
import { localStorageWritable } from "@babichjacob/svelte-localstorage";
import utils from "../../utils";

export const pageHistory = writable([]);

// One-time migration: lower untouched old 5000ms default to 2000ms
try {
    const MIGRATION_KEY = "playerHideUiMigratedV2";
    if (typeof localStorage !== "undefined" && !localStorage.getItem(MIGRATION_KEY)) {
        const raw = localStorage.getItem("playerSettings");
        if (raw) {
            const parsed = JSON.parse(raw);
            if (parsed && typeof parsed === "object" && Number(parsed.timeHideInterface) === 5000) {
                parsed.timeHideInterface = 2000;
                localStorage.setItem("playerSettings", JSON.stringify(parsed));
            }
        }
        localStorage.setItem(MIGRATION_KEY, "1");
    }
} catch {}

export const playerSettingsStore = localStorageWritable(
    "playerSettings",
    utils.playerDefaultSettings,
);
