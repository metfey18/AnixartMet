<script>
    import { CommonResult } from "anixartjs/dist/models/common/enums";
    import { SignInResult } from "anixartjs/dist/models/auth/enums";
    import MetaInfo from "../components/gui/MetaInfo.svelte";
    import BaseMainButton from "../components/buttons/BaseMainButton.svelte";
    import { fade } from "svelte/transition";
    let lastError = null;
    let waitLogin = false;
    let errorTimeout = null;

    function setError(error) {
        lastError = error;

        if (errorTimeout) clearTimeout(errorTimeout);

        errorTimeout = setTimeout(() => {
            lastError = null;
        }, 5000);
    }

    async function login(e) {
        e?.preventDefault();
        if (waitLogin) return;
        waitLogin = true;
        lastError = null;

        const loginVal = document.getElementById("login").value;
        const passwordVal = document.getElementById("password").value;

        try {
            const res = await anixApi.auth.signIn({ login: loginVal, password: passwordVal });

            switch (res.code) {
                case CommonResult.Ok:
                    setAnixSession({
                        id: res.profile.id,
                        token: res.profileToken.token,
                    });
                    analytics.trackEvent("new_login");
                    location.reload();
                    break;
                case SignInResult.InvalidLogin:
                    setError("Неверный логин!");
                    break;
                case SignInResult.InvalidPassword:
                    setError("Неверный пароль!");
                    break;
                default:
                    setError("Не удалось войти");
            }
        } catch {
            setError("Не удалось связаться с сервером");
        } finally {
            waitLogin = false;
        }
    }
</script>

<MetaInfo subTitle="Вход" />

<div class="login-page">
    {#if lastError}
        <div
            class="login-error"
            in:fade={{ duration: 200 }}
            out:fade={{ duration: 300 }}
        >
            {lastError}
        </div>
    {/if}
    <form class="login-form" onsubmit={login}>
        <div class="login-form-title">С возвращением</div>
        <div class="login-form-input">
            <div class="login-form-input-label">Логин</div>
            <input type="text" id="login" autocomplete="username" />
        </div>
        <div class="login-form-input">
            <div class="login-form-input-label">Пароль</div>
            <input type="password" id="password" autocomplete="current-password" />
        </div>
        <div class="login-form-button">
            <BaseMainButton
                style="primary"
                width="100%"
                borderRadius={6}
                height={34}
                isLoading={waitLogin}
                onClickCallback={async () => await login()}
                >Войти</BaseMainButton
            >
        </div>
        <div class="login-register-wrap">
            <span class="login-register-label">Нет аккаунта?</span>
            <button
                type="button"
                class="login-register-btn"
                onclick={() => window.winApi?.openLink("https://anixart.site/")}
            >
                Зарегистрироваться на anixart.site
            </button>
            <span class="login-register-hint">
                Откроется сайт anixart.site. После создания аккаунта введите логин и пароль выше.
            </span>
        </div>
    </form>
</div>

<style>
    .login-page {
        width: 100%;
        height: 100%;
        display: flex;
        flex-direction: column;
        justify-content: center;
        align-items: center;
    }

    .login-form {
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        width: 35%;
        border-radius: 10px;
        padding-left: 20px;
        padding-right: 20px;
    }

    .login-error {
        position: absolute;
        top: 50px;
        margin-bottom: 10px;
        width: 35%;
        background-color: var(--danger-color);
        color: var(--main-text-color);
        text-align: center;
        padding: 10px;
        border-radius: 6px;
    }

    .login-form-input {
        display: flex;
        flex-direction: column;
        margin-top: 10px;
        margin-bottom: 10px;
        width: 100%;
    }

    .login-form-input-label {
        font-size: 16px;
        color: var(--secondary-text-color);
        margin-bottom: 5px;
    }

    .login-form-input input[type="text"],
    .login-form-input input[type="password"] {
        width: 100%;
        height: 40px;
        border-radius: 6px;
        border: 1px solid var(--rate-back-color);
        background-color: var(--alt-background-color);
        color: var(--main-text-color);
        padding: 0 10px;
        box-sizing: border-box;
    }

    .login-form-title {
        font-size: 24px;
        font-weight: bold;
    }

    .login-form-button {
        margin: 10px 0;
        width: 100%;
    }

    .login-register-wrap {
        width: 100%;
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 6px;
        margin-top: 8px;
        padding-top: 12px;
        border-top: 1px solid var(--alt-gray-background-color, #2c2828);
    }

    .login-register-label {
        font-size: 13px;
        color: var(--secondary-text-color);
    }

    .login-register-btn {
        width: 100%;
        height: 36px;
        border-radius: 6px;
        background-color: var(--alt-background-color);
        border: 1px solid var(--rate-back-color);
        color: var(--main-text-color);
        font-size: 13.5px;
        font-weight: 600;
        transition: background-color 0.15s;
    }

    .login-register-btn:hover {
        background-color: var(--select-button-color);
    }

    .login-register-hint {
        font-size: 11.5px;
        color: var(--third-text-color);
        text-align: center;
        line-height: 1.35;
    }
</style>
