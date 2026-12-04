import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const backendDirectory = resolve(dirname(fileURLToPath(import.meta.url)), '..');

function escapeProperty(value) {
  return value
    .replaceAll('\\', '\\\\')
    .replaceAll('\r', '\\r')
    .replaceAll('\n', '\\n')
    .replaceAll('\t', '\\t')
    .replace(/^ +/, (spaces) => '\\ '.repeat(spaces.length));
}

const generatedKeys = ['JWT_SECRET', 'INTERNAL_API_KEY', 'APP_MFA_ENCRYPTION_KEY'];

function keyValue(name, environment) {
  const value = environment[name] || randomBytes(32).toString('hex');
  if (value.length < 32) {
    throw new Error(`${name} en az 32 karakter olmalıdır. Mevcut ortam ayarını düzeltin.`);
  }
  return value;
}

export function initializeLocalEnvironment({
  directory = backendDirectory,
  environment = process.env,
} = {}) {
  const target = join(directory, '.env');
  if (existsSync(target)) {
    // Older files predate APP_MFA_ENCRYPTION_KEY; add only keys that are absent, never rewrite values.
    const existing = readFileSync(target, 'utf8');
    const missing = generatedKeys.filter((name) => !new RegExp(`^${name}=.+$`, 'm').test(existing));
    if (!missing.length) return { path: target, created: false, added: [] };
    const newline = existing.includes('\r\n') ? '\r\n' : '\n';
    let content = existing.replace(/\r?\n?$/, newline);
    for (const name of missing) {
      const line = `${name}=${escapeProperty(keyValue(name, environment))}`;
      const empty = new RegExp(`^${name}=\\r?$`, 'm');
      content = empty.test(content)
        ? content.replace(empty, (match) => `${line}${match.endsWith('\r') ? '\r' : ''}`)
        : `${content}${line}${newline}`;
    }
    writeFileSync(target, content, { encoding: 'utf8', mode: 0o600 });
    return { path: target, created: false, added: missing };
  }

  let content = readFileSync(join(directory, '.env.example'), 'utf8');
  for (const name of generatedKeys) {
    const value = keyValue(name, environment);
    const pattern = new RegExp(`^${name}=\\r?$`, 'm');
    if (!pattern.test(content)) throw new Error(`.env.example içinde ${name} alanı bulunamadı.`);
    content = content.replace(pattern, (match) => `${name}=${escapeProperty(value)}${match.endsWith('\r') ? '\r' : ''}`);
  }

  // Exclusive creation preserves files written by another process; keys never enter stdout.
  writeFileSync(target, content, { encoding: 'utf8', flag: 'wx', mode: 0o600 });
  return { path: target, created: true, added: generatedKeys };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const result = initializeLocalEnvironment();
    console.log(result.created
      ? 'backend/.env oluşturuldu. Ortak anahtarların yüklenmesi için tüm backend servislerini yeniden başlatın.'
      : result.added.length
        ? `Mevcut backend/.env korundu; eksik anahtarlar eklendi: ${result.added.join(', ')}. Servisleri yeniden başlatın.`
        : 'Mevcut backend/.env korundu; hiçbir değer değiştirilmedi.');
  } catch (error) {
    console.error(error instanceof Error ? error.message : 'Yerel yapılandırma oluşturulamadı.');
    process.exitCode = 1;
  }
}
