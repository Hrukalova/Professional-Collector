export const textLimits = { short: 180, long: 6000, url: 2048, vacancy: 30000 };
export const skillRequestLimit = 24000;

export function textError(value, { required, limit = textLimits.short } = {}) {
  if (!value.trim() && required) return required;
  return value.length > limit ? `Сократите текст до ${limit.toLocaleString('ru')} символов.` : '';
}

export function normalizeUrl(value) {
  const input = value.trim();
  if (!input) return '';
  if (input.length > textLimits.url || /[\p{Cc}\s]/u.test(input)) return null;
  const candidate = /^[\p{L}\d-]+(?:\.[\p{L}\d-]+)+(?:[/:?#]|$)/u.test(input) ? `https://${input}` : input;
  if (!/^https?:\/\//iu.test(candidate)) return null;
  try {
    const url = new URL(candidate);
    return url.hostname && !url.username && !url.password ? candidate : null;
  } catch {
    return null;
  }
}

export const urlError = value => normalizeUrl(value) === null ? 'Введите полный адрес с http:// или https://.' : '';

export function emailError(value) {
  const email = value.trim();
  if (!email) return '';
  const [local, host, extra] = email.split('@');
  const allowedLocal = /^[\p{L}\p{N}!#$%&'*+\-/=?^_`{|}~.]+$/u;
  const label = /^[\p{L}\p{N}](?:[\p{L}\p{N}-]*[\p{L}\p{N}])?$/u;
  const domains = host?.split('.') ?? [];
  if (extra !== undefined || email.length > 254 || local.length > 64 || !allowedLocal.test(local)
    || local.startsWith('.') || local.endsWith('.') || local.includes('..')
    || domains.length < 2 || domains.some(part => part.length > 63 || !label.test(part))) {
    return 'Введите адрес в формате name@example.com.';
  }
  return '';
}

export function focusFormError(form, errors) {
  const keys = Object.keys(errors);
  requestAnimationFrame(() => {
    for (const key of (keys.length > 1 ? ['form-errors', ...keys] : keys)) {
      const target = form.querySelector(`#${CSS.escape(key)}`);
      if (target) { target.focus(); return; }
    }
  });
}

export function safeXmlText(value) {
  // XML 1.0 permits TAB, LF and CR, and excludes isolated UTF-16 surrogates.
  return value.replace(/[^\u0009\u000A\u000D\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu, '');
}
