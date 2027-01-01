<script>
    import { CommonResult } from "anixartjs/dist/models/common/enums";
    import {
        SignInResult,
        SignUpResult,
        VerifyResult,
        ResendResult,
        RestoreResult,
        RestoreVerifyResult,
        RestoreResendResult,
        CheckLoginResult,
    } from "anixartjs/dist/models/auth/enums";
    import MetaInfo from "../components/gui/MetaInfo.svelte";
    import BaseMainButton from "../components/buttons/BaseMainButton.svelte";
    import { onDestroy } from "svelte";

    // "login" | "register" | "restore"
    let mode = "login";
    let lastError = null;
    let lastSuccess = null;
    let busy = false;
    let errorTimeout = null;
    let successTimeout = null;

    // Login state
    let loginVal = "";
    let passwordVal = "";
    let showPassword = false;

    // Register state
    let regStep = 1; // 1 = form, 2 = email verification code
    let regLogin = "";
    let regEmail = "";
    let regPassword = "";
    let regPasswordRepeat = "";
    let showRegPassword = false;
    let regHash = "";
    let regCode = "";
    let regCodeLength = null;
    let checkingLogin = false;
    let loginAvailability = null; // { available: boolean, suggested: string[], checkedLogin: string }
    let suggestedLogins = [];

    // Restore state
    let restoreStep = 1; // 1 = login/email, 2 = code + new password
    let restoreData = "";
    let restoreHash = "";
    let restoreCode = "";
    let restoreNewPassword = "";
    let showRestorePassword = false;

    // Resend cooldown timer
    let resendCooldown = 0;
    let cooldownTimer = null;

    function startCooldown(seconds = 60) {
        resendCooldown = Math.max(15, Math.min(300, Math.round(seconds || 60)));
        clearInterval(cooldownTimer);
        cooldownTimer = setInterval(() => {
            if (resendCooldown <= 1) {
                resendCooldown = 0;
                clearInterval(cooldownTimer);
                cooldownTimer = null;
            } else {
                resendCooldown -= 1;
            }
        }, 1000);
    }

    function setError(message) {
        lastSuccess = null;
        lastError = message;
        clearTimeout(errorTimeout);
        errorTimeout = setTimeout(() => {
            lastError = null;
        }, 8000);
    }

    function setSuccess(message) {
        lastError = null;
        lastSuccess = message;
        clearTimeout(successTimeout);
        successTimeout = setTimeout(() => {
            lastSuccess = null;
        }, 6000);
    }

    function switchMode(nextMode) {
        if (busy) return;
        mode = nextMode;
        lastError = null;
        lastSuccess = null;
    }

    function finishAuth(res) {
        setAnixSession({
            id: res.profile.id,
            token: res.profileToken.token,
        });
        analytics?.trackEvent?.("new_login");
        location.reload();
    }

    function signUpErrorText(code) {
        switch (code) {
            case SignUpResult.InvalidLogin:
                return "Недопустимый логин (используй 3–20 латинских букв, цифр или _)";
            case SignUpResult.InvalidEmail:
                return "Неверный формат email";
            case SignUpResult.InvalidPassword:
                return "Слишком короткий или простой пароль (нужно минимум 6 символов)";
            case SignUpResult.LoginAlreadyTaken:
                return "Этот логин уже занят — выбери другой";
            case SignUpResult.EmailAlreadyTaken:
                return "Эта почта уже привязана к другому аккаунту Anixart";
            case SignUpResult.CodeAlreadySend:
                return "Код уже отправлен — проверь почту (и папку «Спам»)";
            case SignUpResult.CodeCannotSend:
                return "Не удалось отправить письмо с кодом на эту почту";
            case SignUpResult.EmailServiceDisallowed:
                return "Этот почтовый сервис не поддерживается (попробуй Gmail, Yandex или Mail.ru)";
            case SignUpResult.TooManyRegistrations:
                return "Слишком много регистраций подряд — попробуй позже";
            default:
                return `Не удалось зарегистрироваться (код ${code})`;
        }
    }

    function verifyErrorText(code) {
        switch (code) {
            case VerifyResult.CodeInvalid:
                return "Неверный код подтверждения — проверь письмо";
            case VerifyResult.CodeExpired:
                return "Срок действия кода истёк — нажми «Отправить ещё раз»";
            case VerifyResult.InvalidHash:
                return "Сессия подтверждения устарела — начни регистрацию заново";
            case VerifyResult.LoginAlreadyTaken:
                return "Пока ждали код, этот логин уже заняли";
            case VerifyResult.EmailAlreadyTaken:
                return "Эта почта уже используется";
            default:
                return `Не удалось подтвердить регистрацию (код ${code})`;
        }
    }

    function restoreErrorText(code) {
        switch (code) {
            case RestoreResult.ProfileNotFound:
                return "Аккаунт с таким логином или email не найден в Anixart";
            case RestoreResult.CodeAlreadySend:
                return "Код восстановления уже отправлен на почту";
            case RestoreResult.CodeCannotSend:
                return "Не удалось отправить письмо с кодом";
            default:
                return `Не удалось отправить код восстановления (код ${code})`;
        }
    }

    function restoreVerifyErrorText(code) {
        switch (code) {
            case RestoreVerifyResult.ProfileNotFound:
                return "Аккаунт не найден";
            case RestoreVerifyResult.InvalidPassword:
                return "Новый пароль не подходит (нужно минимум 6 символов)";
            case RestoreVerifyResult.CodeInvalid:
                return "Неверный код подтверждения";
            case RestoreVerifyResult.CodeExpired:
                return "Срок действия кода истёк — запроси новый";
            case RestoreVerifyResult.InvalidHash:
                return "Сессия восстановления устарела — начни заново";
            default:
                return `Не удалось сбросить пароль (код ${code})`;
        }
    }

    async function doLogin(e) {
        e?.preventDefault();
        if (busy) return;
        const cleanLogin = loginVal.trim();
        const cleanPassword = passwordVal;
        if (!cleanLogin) {
            setError("Введите логин");
            return;
        }
        if (!cleanPassword) {
            setError("Введите пароль");
            return;
        }

        busy = true;
        lastError = null;
        try {
            const res = await anixApi.auth.signIn({ login: cleanLogin, password: cleanPassword });
            if (res?.code === CommonResult.Ok && res?.profile?.id && res?.profileToken?.token) {
                finishAuth(res);
                return;
            }
            switch (res?.code) {
                case SignInResult.InvalidLogin:
                    if (cleanLogin.includes("@")) {
                        setError("Anixart входит по логину (нику), а не по email! Введи свой логин или восстанови доступ во вкладке «Пароль».");
                    } else {
                        setError(`Логин «${cleanLogin}» не найден в базе Anixart. Проверь опечатку (если вход был через Google/VK/Telegram — задай пароль через вкладку «Пароль»).`);
                    }
                    break;
                case SignInResult.InvalidPassword:
                    setError("Неверный пароль! Проверь раскладку или воспользуйся вкладкой «Пароль».");
                    break;
                default:
                    setError(`Не удалось войти (код ${res?.code ?? "unknown"})`);
            }
        } catch (err) {
            console.error("[Auth] signIn error:", err);
            const msg = String(err?.message || "");
            if (msg.includes("HTTP 403") || msg.includes("HTTP 429")) {
                setError("Сервер Anixart отклонил запрос (HTTP 403/429 — возможно, мешает VPN). Попробуй выключить VPN.");
            } else if (msg.includes("HTTP ")) {
                setError(`Ошибка сервера Anixart (${msg.match(/HTTP \d+/)?.[0] || "HTTP"}).`);
            } else {
                setError("Не удалось связаться ни с одним сервером Anixart — проверь интернет или VPN.");
            }
        } finally {
            busy = false;
        }
    }

    async function checkLoginAvailability() {
        const cleanLogin = regLogin.trim();
        if (!cleanLogin || checkingLogin) return;
        checkingLogin = true;
        loginAvailability = null;
        suggestedLogins = [];
        try {
            const res = await anixApi.auth.checkLogin(cleanLogin);
            if (res?.code === CommonResult.Ok) {
                loginAvailability = {
                    available: Boolean(res.available),
                    checkedLogin: cleanLogin,
                };
                suggestedLogins = Array.isArray(res.suggested_logins) ? res.suggested_logins.slice(0, 5) : [];
            } else if (res?.code === CheckLoginResult.InvalidLogin) {
                setError("Недопустимый логин (3–20 латинских букв, цифр или _)");
            }
        } catch {
            setError("Не удалось проверить логин");
        } finally {
            checkingLogin = false;
        }
    }

    async function doRegisterStep1(e) {
        e?.preventDefault();
        if (busy) return;
        const cleanLogin = regLogin.trim();
        const cleanEmail = regEmail.trim();
        if (!cleanLogin || cleanLogin.length < 3) {
            setError("Логин должен быть не короче 3 символов");
            return;
        }
        if (!cleanEmail || !cleanEmail.includes("@")) {
            setError("Введите корректный email");
            return;
        }
        if (!regPassword || regPassword.length < 6) {
            setError("Пароль должен быть не короче 6 символов");
            return;
        }
        if (regPassword !== regPasswordRepeat) {
            setError("Пароли не совпадают");
            return;
        }

        busy = true;
        lastError = null;
        suggestedLogins = [];
        try {
            const res = await anixApi.auth.signUp(
                { login: cleanLogin, email: cleanEmail, password: regPassword },
                true,
            );
            if (res?.code === CommonResult.Ok && res?.hash) {
                regLogin = cleanLogin;
                regEmail = cleanEmail;
                regHash = res.hash;
                regCode = "";
                regCodeLength = res.code_length ?? null;
                regStep = 2;
                startCooldown(res.code_time_left || 60);
                setSuccess(`Письмо с кодом отправлено на ${cleanEmail}`);
                return;
            }
            if (res?.code === SignUpResult.CodeAlreadySend && res?.hash) {
                regLogin = cleanLogin;
                regEmail = cleanEmail;
                regHash = res.hash;
                regStep = 2;
                startCooldown(res.code_time_left || 45);
                setError("Код уже был отправлен — введи его ниже (проверь папку «Спам»).");
                return;
            }
            if (Array.isArray(res?.suggested_logins) && res.suggested_logins.length > 0) {
                suggestedLogins = res.suggested_logins.slice(0, 5);
            }
            setError(signUpErrorText(res?.code));
        } catch (err) {
            console.error("[Auth] signUp error:", err);
            setError("Не удалось связаться с сервером Anixart");
        } finally {
            busy = false;
        }
    }

    async function doRegisterVerify(e) {
        e?.preventDefault();
        if (busy) return;
        const cleanCode = regCode.trim();
        if (!cleanCode) {
            setError("Введи код из письма");
            return;
        }

        busy = true;
        lastError = null;
        try {
            const res = await anixApi.auth.verify({
                login: regLogin.trim(),
                email: regEmail.trim(),
                password: regPassword,
                hash: regHash,
                code: cleanCode,
            });
            if (res?.code === CommonResult.Ok && res?.profile?.id && res?.profileToken?.token) {
                finishAuth(res);
                return;
            }
            setError(verifyErrorText(res?.code));
        } catch (err) {
            console.error("[Auth] verify error:", err);
            setError("Не удалось связаться с сервером Anixart");
        } finally {
            busy = false;
        }
    }

    async function doRegisterResend() {
        if (busy || resendCooldown > 0 || !regHash) return;
        busy = true;
        try {
            const res = await anixApi.auth.resend(
                {
                    login: regLogin.trim(),
                    email: regEmail.trim(),
                    password: regPassword,
                    vkAccessToken: "",
                    googleIdToken: "",
                    telegramIdToken: "",
                    yandexAccessToken: "",
                    hash: regHash,
                },
                true,
            );
            if (res?.code === CommonResult.Ok) {
                startCooldown(60);
                setSuccess("Отправили код повторно!");
            } else if (res?.code === ResendResult.InvalidHash) {
                regStep = 1;
                setError("Сессия истекла — отправь форму регистрации ещё раз");
            } else {
                setError(`Не удалось отправить код повторно (код ${res?.code ?? "unknown"})`);
            }
        } catch {
            setError("Не удалось связаться с сервером Anixart");
        } finally {
            busy = false;
        }
    }

    async function doRestoreStep1(e) {
        e?.preventDefault();
        if (busy) return;
        const cleanData = restoreData.trim();
        if (!cleanData) {
            setError("Введите логин или email аккаунта");
            return;
        }

        busy = true;
        lastError = null;
        try {
            const res = await anixApi.auth.restore(cleanData, true);
            if (res?.code === CommonResult.Ok && res?.hash) {
                restoreData = cleanData;
                restoreHash = res.hash;
                restoreCode = "";
                restoreStep = 2;
                startCooldown(res.code_time_left || 60);
                setSuccess("Код восстановления отправлен на почту аккаунта");
                return;
            }
            if (res?.code === RestoreResult.CodeAlreadySend && res?.hash) {
                restoreData = cleanData;
                restoreHash = res.hash;
                restoreStep = 2;
                startCooldown(res.code_time_left || 45);
                setError("Код уже отправлен — проверь почту (и папку «Спам»).");
                return;
            }
            setError(restoreErrorText(res?.code));
        } catch {
            setError("Не удалось связаться с сервером Anixart");
        } finally {
            busy = false;
        }
    }

    async function doRestoreVerify(e) {
        e?.preventDefault();
        if (busy) return;
        const cleanCode = restoreCode.trim();
        if (!cleanCode) {
            setError("Введите код из письма");
            return;
        }
        if (!restoreNewPassword || restoreNewPassword.length < 6) {
            setError("Новый пароль должен быть не короче 6 символов");
            return;
        }

        busy = true;
        lastError = null;
        try {
            const res = await anixApi.auth.restoreVerify({
                data: restoreData.trim(),
                password: restoreNewPassword,
                hash: restoreHash,
                code: cleanCode,
            });
            if (res?.code === CommonResult.Ok && res?.profile?.id && res?.profileToken?.token) {
                finishAuth(res);
                return;
            }
            setError(restoreVerifyErrorText(res?.code));
        } catch {
            setError("Не удалось связаться с сервером Anixart");
        } finally {
            busy = false;
        }
    }

    async function doRestoreResend() {
        if (busy || resendCooldown > 0 || !restoreHash) return;
        busy = true;
        try {
            const res = await anixApi.auth.restoreResend(
                {
                    data: restoreData.trim(),
                    password: restoreNewPassword || "",
                    hash: restoreHash,
                },
                true,
            );
            if (res?.code === CommonResult.Ok) {
                startCooldown(60);
                setSuccess("Отправили новый код на почту!");
            } else if (res?.code === RestoreResendResult.InvalidHash) {
                restoreStep = 1;
                setError("Сессия истекла — запроси код заново");
            } else {
                setError(`Не удалось отправить код повторно (код ${res?.code ?? "unknown"})`);
            }
        } catch {
            setError("Не удалось связаться с сервером Anixart");
        } finally {
            busy = false;
        }
    }

    onDestroy(() => {
        clearTimeout(errorTimeout);
        clearTimeout(successTimeout);
        clearInterval(cooldownTimer);
    });
</script>

<MetaInfo subTitle={mode === "register" ? "Регистрация" : mode === "restore" ? "Восстановление" : "Вход"} />

<div class="login-page">
    <div class="auth-card flex-column">
        <div class="auth-tabs flex-row">
            <button
                type="button"
                class="auth-tab"
                class:active={mode === "login"}
                onclick={() => switchMode("login")}
            >
                Вход
            </button>
            <button
                type="button"
                class="auth-tab"
                class:active={mode === "register"}
                onclick={() => switchMode("register")}
            >
                Регистрация
            </button>
            <button
                type="button"
                class="auth-tab"
                class:active={mode === "restore"}
                onclick={() => switchMode("restore")}
            >
                Пароль
            </button>
        </div>

        {#if lastError}
            <div class="login-toast error">
                {lastError}
            </div>
        {:else if lastSuccess}
            <div class="login-toast success">
                {lastSuccess}
            </div>
        {/if}

        {#if mode === "login"}
            <form class="login-form" onsubmit={doLogin}>
                <div class="login-form-title">С возвращением</div>
                <div class="login-form-sub">Вход в официальный аккаунт Anixart</div>

                <div class="login-form-input">
                    <label class="login-form-input-label" for="login">Логин</label>
                    <input
                        type="text"
                        id="login"
                        bind:value={loginVal}
                        autocomplete="username"
                        placeholder="Твой логин (ник) в Anixart"
                    />
                    {#if loginVal.includes("@")}
                        <span class="field-status warn">⚠ Anixart принимает логин (ник), а не email</span>
                    {/if}
                </div>

                <div class="login-form-input">
                    <label class="login-form-input-label" for="password">Пароль</label>
                    <div class="password-wrap">
                        <input
                            type={showPassword ? "text" : "password"}
                            id="password"
                            bind:value={passwordVal}
                            autocomplete="current-password"
                            placeholder="••••••••"
                        />
                        <button
                            type="button"
                            class="pw-toggle"
                            onclick={() => (showPassword = !showPassword)}
                            title={showPassword ? "Скрыть пароль" : "Показать пароль"}
                        >
                            {showPassword ? "🙈" : "👁"}
                        </button>
                    </div>
                </div>

                <div class="login-form-button">
                    <BaseMainButton
                        type="submit"
                        style="primary"
                        width="100%"
                        borderRadius={8}
                        height={38}
                        isLoading={busy}
                        onClickCallback={null}
                    >
                        Войти
                    </BaseMainButton>
                </div>

                <div class="auth-links-row flex-row">
                    <button type="button" class="link-btn" onclick={() => switchMode("restore")}>
                        Забыли пароль?
                    </button>
                    <button type="button" class="link-btn accent" onclick={() => switchMode("register")}>
                        Создать аккаунт →
                    </button>
                </div>
            </form>
        {:else if mode === "register"}
            {#if regStep === 1}
                <form class="login-form" onsubmit={doRegisterStep1}>
                    <div class="login-form-title">Регистрация в Anixart</div>
                    <div class="login-form-sub">Аккаунт создаётся напрямую на серверах Anixart</div>

                    <div class="login-form-input">
                        <label class="login-form-input-label" for="reg-login">Логин</label>
                        <div class="inline-row">
                            <input
                                type="text"
                                id="reg-login"
                                bind:value={regLogin}
                                autocomplete="username"
                                maxlength="20"
                                placeholder="3–20 символов (например: anime_fan)"
                                oninput={() => (loginAvailability = null)}
                            />
                            <button
                                type="button"
                                class="check-btn"
                                disabled={checkingLogin || !regLogin.trim()}
                                onclick={checkLoginAvailability}
                            >
                                {checkingLogin ? "…" : "Проверить"}
                            </button>
                        </div>
                        {#if loginAvailability && loginAvailability.checkedLogin === regLogin.trim()}
                            <span class="field-status" class:ok={loginAvailability.available} class:bad={!loginAvailability.available}>
                                {loginAvailability.available ? "✓ Логин свободен" : "✗ Этот логин уже занят"}
                            </span>
                        {/if}
                        {#if suggestedLogins.length > 0}
                            <div class="suggested-row flex-row">
                                <span class="suggested-label">Варианты:</span>
                                {#each suggestedLogins as s}
                                    <button
                                        type="button"
                                        class="suggested-chip"
                                        onclick={() => {
                                            regLogin = s;
                                            loginAvailability = { available: true, checkedLogin: s };
                                        }}
                                    >
                                        {s}
                                    </button>
                                {/each}
                            </div>
                        {/if}
                    </div>

                    <div class="login-form-input">
                        <label class="login-form-input-label" for="reg-email">Email</label>
                        <input
                            type="email"
                            id="reg-email"
                            bind:value={regEmail}
                            autocomplete="email"
                            placeholder="name@gmail.com"
                        />
                    </div>

                    <div class="login-form-input">
                        <label class="login-form-input-label" for="reg-password">Пароль</label>
                        <div class="password-wrap">
                            <input
                                type={showRegPassword ? "text" : "password"}
                                id="reg-password"
                                bind:value={regPassword}
                                autocomplete="new-password"
                                placeholder="Минимум 6 символов"
                            />
                            <button
                                type="button"
                                class="pw-toggle"
                                onclick={() => (showRegPassword = !showRegPassword)}
                                title={showRegPassword ? "Скрыть пароль" : "Показать пароль"}
                            >
                                {showRegPassword ? "🙈" : "👁"}
                            </button>
                        </div>
                    </div>

                    <div class="login-form-input">
                        <label class="login-form-input-label" for="reg-password-repeat">Повтори пароль</label>
                        <input
                            type={showRegPassword ? "text" : "password"}
                            id="reg-password-repeat"
                            bind:value={regPasswordRepeat}
                            autocomplete="new-password"
                            placeholder="Повтори пароль"
                        />
                    </div>

                    <div class="login-form-button">
                        <BaseMainButton
                            type="submit"
                            style="primary"
                            width="100%"
                            borderRadius={8}
                            height={38}
                            isLoading={busy}
                            onClickCallback={null}
                        >
                            Получить код на почту
                        </BaseMainButton>
                    </div>
                </form>
            {:else}
                <form class="login-form" onsubmit={doRegisterVerify}>
                    <div class="login-form-title">Подтверди почту</div>
                    <div class="login-form-sub">
                        Введи код{regCodeLength ? ` (${regCodeLength} симв.)` : ""}, который пришёл на <b>{regEmail}</b>
                    </div>

                    <div class="login-form-input">
                        <label class="login-form-input-label" for="reg-code">Код из письма</label>
                        <input
                            type="text"
                            id="reg-code"
                            class="code-input"
                            bind:value={regCode}
                            autocomplete="one-time-code"
                            placeholder="Например: 123456"
                        />
                    </div>

                    <div class="login-form-button">
                        <BaseMainButton
                            type="submit"
                            style="primary"
                            width="100%"
                            borderRadius={8}
                            height={38}
                            isLoading={busy}
                            onClickCallback={null}
                        >
                            Подтвердить и войти
                        </BaseMainButton>
                    </div>

                    <div class="auth-links-row flex-row">
                        <button type="button" class="link-btn" onclick={() => (regStep = 1)}>
                            ← Изменить данные
                        </button>
                        <button
                            type="button"
                            class="link-btn accent"
                            disabled={resendCooldown > 0 || busy}
                            onclick={doRegisterResend}
                        >
                            {resendCooldown > 0 ? `Повторить (${resendCooldown}с)` : "Отправить ещё раз"}
                        </button>
                    </div>
                </form>
            {/if}
        {:else if mode === "restore"}
            {#if restoreStep === 1}
                <form class="login-form" onsubmit={doRestoreStep1}>
                    <div class="login-form-title">Сброс пароля</div>
                    <div class="login-form-sub">Отправим код на почту, привязанную к аккаунту Anixart</div>

                    <div class="login-form-input">
                        <label class="login-form-input-label" for="restore-data">Логин или Email</label>
                        <input
                            type="text"
                            id="restore-data"
                            bind:value={restoreData}
                            autocomplete="username"
                            placeholder="Логин или email"
                        />
                    </div>

                    <div class="login-form-button">
                        <BaseMainButton
                            type="submit"
                            style="primary"
                            width="100%"
                            borderRadius={8}
                            height={38}
                            isLoading={busy}
                            onClickCallback={null}
                        >
                            Отправить код
                        </BaseMainButton>
                    </div>

                    <div class="auth-links-row flex-row">
                        <button type="button" class="link-btn" onclick={() => switchMode("login")}>
                            ← Назад ко входу
                        </button>
                    </div>
                </form>
            {:else}
                <form class="login-form" onsubmit={doRestoreVerify}>
                    <div class="login-form-title">Новый пароль</div>
                    <div class="login-form-sub">Введи код из письма и придумай новый пароль</div>

                    <div class="login-form-input">
                        <label class="login-form-input-label" for="restore-code">Код из письма</label>
                        <input
                            type="text"
                            id="restore-code"
                            class="code-input"
                            bind:value={restoreCode}
                            autocomplete="one-time-code"
                            placeholder="Код подтверждения"
                        />
                    </div>

                    <div class="login-form-input">
                        <label class="login-form-input-label" for="restore-pw">Новый пароль</label>
                        <div class="password-wrap">
                            <input
                                type={showRestorePassword ? "text" : "password"}
                                id="restore-pw"
                                bind:value={restoreNewPassword}
                                autocomplete="new-password"
                                placeholder="Минимум 6 символов"
                            />
                            <button
                                type="button"
                                class="pw-toggle"
                                onclick={() => (showRestorePassword = !showRestorePassword)}
                                title={showRestorePassword ? "Скрыть пароль" : "Показать пароль"}
                            >
                                {showRestorePassword ? "🙈" : "👁"}
                            </button>
                        </div>
                    </div>

                    <div class="login-form-button">
                        <BaseMainButton
                            type="submit"
                            style="primary"
                            width="100%"
                            borderRadius={8}
                            height={38}
                            isLoading={busy}
                            onClickCallback={null}
                        >
                            Сменить пароль и войти
                        </BaseMainButton>
                    </div>

                    <div class="auth-links-row flex-row">
                        <button type="button" class="link-btn" onclick={() => (restoreStep = 1)}>
                            ← Назад
                        </button>
                        <button
                            type="button"
                            class="link-btn accent"
                            disabled={resendCooldown > 0 || busy}
                            onclick={doRestoreResend}
                        >
                            {resendCooldown > 0 ? `Повторить (${resendCooldown}с)` : "Отправить ещё раз"}
                        </button>
                    </div>
                </form>
            {/if}
        {/if}

        <div class="auth-notice">
            Вход и регистрация работают напрямую с официальными серверами Anixart.
            Сайт <b>anixart.site</b> — сторонний, его аккаунты здесь не подходят.
        </div>
    </div>
</div>

<style>
    .login-page {
        width: 100%;
        height: 100%;
        display: flex;
        flex-direction: column;
        justify-content: center;
        align-items: center;
        position: relative;
        padding: 20px;
        box-sizing: border-box;
    }

    .login-toast {
        width: 100%;
        color: #fff;
        text-align: center;
        padding: 9px 12px;
        border-radius: 10px;
        font-size: 12.5px;
        font-weight: 600;
        line-height: 1.4;
        box-sizing: border-box;
    }

    .login-toast.error {
        background: rgba(196, 48, 65, 0.24);
        border: 1px solid rgba(255, 110, 124, 0.45);
        color: #ffd5d9;
    }

    .login-toast.success {
        background: rgba(34, 158, 92, 0.22);
        border: 1px solid rgba(94, 230, 150, 0.45);
        color: #c8fbe0;
    }

    .auth-card {
        width: 100%;
        max-width: 420px;
        padding: 20px 22px 18px;
        border-radius: 18px;
        background: rgba(20, 19, 28, 0.78);
        border: 1px solid rgba(255, 255, 255, 0.1);
        box-shadow: 0 22px 54px rgba(0, 0, 0, 0.48);
        backdrop-filter: blur(14px);
        box-sizing: border-box;
        gap: 14px;
    }

    .auth-tabs {
        width: 100%;
        background: rgba(255, 255, 255, 0.05);
        border: 1px solid rgba(255, 255, 255, 0.08);
        border-radius: 11px;
        padding: 4px;
        gap: 4px;
        box-sizing: border-box;
    }

    .auth-tab {
        flex: 1;
        height: 32px;
        border-radius: 8px;
        border: none;
        background: transparent;
        color: var(--secondary-text-color);
        font-size: 13px;
        font-weight: 700;
        cursor: pointer;
        transition: background 0.15s ease, color 0.15s ease;
    }

    .auth-tab:hover {
        color: var(--main-text-color);
    }

    .auth-tab.active {
        background: linear-gradient(135deg, var(--accent-color), var(--accent-deep));
        color: #fff;
    }

    .login-form {
        display: flex;
        flex-direction: column;
        width: 100%;
        gap: 10px;
    }

    .login-form-title {
        font-size: 21px;
        font-weight: 800;
        text-align: center;
        color: var(--main-text-color);
    }

    .login-form-sub {
        font-size: 12.5px;
        color: var(--secondary-text-color);
        text-align: center;
        line-height: 1.38;
        margin-top: -4px;
        margin-bottom: 2px;
    }

    .login-form-input {
        display: flex;
        flex-direction: column;
        width: 100%;
        gap: 5px;
    }

    .login-form-input-label {
        font-size: 13px;
        font-weight: 600;
        color: var(--secondary-text-color);
    }

    .login-form-input input[type="text"],
    .login-form-input input[type="email"],
    .login-form-input input[type="password"] {
        width: 100%;
        height: 40px;
        border-radius: 9px;
        border: 1px solid rgba(255, 255, 255, 0.12);
        background-color: rgba(10, 10, 16, 0.65);
        color: var(--main-text-color);
        padding: 0 12px;
        box-sizing: border-box;
        font-size: 13.5px;
        outline: none;
        transition: border-color 0.15s ease;
    }

    .login-form-input input:focus {
        border-color: var(--accent-color);
    }

    .code-input {
        letter-spacing: 0.12em;
        font-weight: 700;
        text-align: center;
        font-size: 16px !important;
    }

    .password-wrap {
        position: relative;
        width: 100%;
    }

    .password-wrap input {
        padding-right: 40px !important;
    }

    .pw-toggle {
        position: absolute;
        right: 6px;
        top: 50%;
        transform: translateY(-50%);
        width: 28px;
        height: 28px;
        border-radius: 6px;
        background: transparent;
        border: none;
        color: var(--secondary-text-color);
        font-size: 14px;
        cursor: pointer;
    }

    .pw-toggle:hover {
        color: var(--main-text-color);
        background: rgba(255, 255, 255, 0.08);
    }

    .inline-row {
        display: flex;
        gap: 7px;
        width: 100%;
    }

    .inline-row input {
        flex: 1;
        min-width: 0;
    }

    .check-btn {
        height: 40px;
        padding: 0 12px;
        border-radius: 9px;
        border: 1px solid rgba(255, 255, 255, 0.14);
        background: rgba(255, 255, 255, 0.07);
        color: var(--main-text-color);
        font-size: 12.5px;
        font-weight: 700;
        white-space: nowrap;
        cursor: pointer;
    }

    .check-btn:hover:not(:disabled) {
        background: rgba(var(--accent-rgb), 0.2);
        border-color: rgba(var(--accent-rgb), 0.45);
    }

    .check-btn:disabled {
        opacity: 0.5;
        cursor: default;
    }

    .field-status {
        font-size: 12px;
        font-weight: 600;
    }

    .field-status.ok {
        color: #5ee696;
    }

    .field-status.bad {
        color: #ff7e8b;
    }

    .field-status.warn {
        color: #ffd97d;
    }

    .suggested-row {
        gap: 5px;
        flex-wrap: wrap;
        align-items: center;
    }

    .suggested-label {
        font-size: 11.5px;
        color: var(--third-text-color);
    }

    .suggested-chip {
        padding: 2px 8px;
        border-radius: 999px;
        border: 1px solid rgba(var(--accent-rgb), 0.4);
        background: rgba(var(--accent-rgb), 0.14);
        color: var(--accent-soft-hex);
        font-size: 11.5px;
        font-weight: 700;
        cursor: pointer;
    }

    .suggested-chip:hover {
        background: rgba(var(--accent-rgb), 0.28);
        color: #fff;
    }

    .login-form-button {
        margin-top: 4px;
        width: 100%;
    }

    .auth-links-row {
        justify-content: space-between;
        align-items: center;
        gap: 10px;
        margin-top: 2px;
    }

    .link-btn {
        background: transparent;
        border: none;
        padding: 2px 0;
        color: var(--secondary-text-color);
        font-size: 12.5px;
        font-weight: 600;
        cursor: pointer;
    }

    .link-btn:hover:not(:disabled) {
        color: var(--main-text-color);
        text-decoration: underline;
    }

    .link-btn.accent {
        color: var(--accent-soft-hex);
    }

    .link-btn:disabled {
        opacity: 0.5;
        cursor: default;
    }

    .auth-notice {
        padding: 9px 11px;
        border-radius: 10px;
        background: rgba(255, 196, 70, 0.08);
        border: 1px solid rgba(255, 196, 70, 0.22);
        color: rgba(244, 232, 200, 0.9);
        font-size: 11.5px;
        line-height: 1.4;
        text-align: center;
    }

    .auth-notice b {
        color: #ffd97d;
    }
</style>
