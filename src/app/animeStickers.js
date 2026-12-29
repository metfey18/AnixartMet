export const ANIME_STICKERS = [
    { id: "hype", token: "sticker:hype", label: "Хайп!", src: "./assets/stickers/hype.webp", anim: "bounce" },
    { id: "laugh", token: "sticker:laugh", label: "Ржака", src: "./assets/stickers/laugh.webp", anim: "shake" },
    { id: "cry", token: "sticker:cry", label: "Плачу", src: "./assets/stickers/cry.webp", anim: "shiver" },
    { id: "shock", token: "sticker:shock", label: "Шок!", src: "./assets/stickers/shock.webp", anim: "pop" },
    { id: "love", token: "sticker:love", label: "Любовь", src: "./assets/stickers/love.webp", anim: "pulse" },
    { id: "blush", token: "sticker:blush", label: "Смущаюсь", src: "./assets/stickers/blush.webp", anim: "wiggle" },
    { id: "smug", token: "sticker:smug", label: "Хитрый", src: "./assets/stickers/smug.webp", anim: "sway" },
    { id: "angry", token: "sticker:angry", label: "Злюсь!", src: "./assets/stickers/angry.webp", anim: "rage" },
    { id: "popcorn", token: "sticker:popcorn", label: "Попкорн", src: "./assets/stickers/popcorn.webp", anim: "munch" },
    { id: "thumbsup", token: "sticker:thumbsup", label: "Класс!", src: "./assets/stickers/thumbsup.webp", anim: "bounce" },
    { id: "sleepy", token: "sticker:sleepy", label: "Сонно", src: "./assets/stickers/sleepy.webp", anim: "sleep" },
    { id: "clap", token: "sticker:clap", label: "Браво!", src: "./assets/stickers/clap.webp", anim: "clap" },
];

const stickerByToken = new Map(ANIME_STICKERS.map((s) => [s.token, s]));

export function getAnimeSticker(token) {
    return typeof token === "string" ? stickerByToken.get(token) || null : null;
}
