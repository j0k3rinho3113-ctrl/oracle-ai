// netlify/functions/speak.js
// Серверная функция-прокси к ElevenLabs Text-to-Speech.
// API-ключ хранится только здесь, как переменная окружения Netlify (ELEVENLABS_API_KEY),
// и никогда не попадает в код браузера.

exports.handler = async function (event) {
  if (event.httpMethod !== 'POST') {
    return { statusCode: 405, body: 'Method Not Allowed' };
  }

  const API_KEY = process.env.ELEVENLABS_API_KEY;
  const VOICE_ID = process.env.ELEVENLABS_VOICE_ID || '21m00Tcm4TlvDq8ikWAM'; // дефолтный голос ElevenLabs (Rachel), переопределяется в Netlify env

  if (!API_KEY) {
    return {
      statusCode: 500,
      body: JSON.stringify({ error: 'ELEVENLABS_API_KEY не настроен на сервере. Добавьте его в Netlify → Site settings → Environment variables.' })
    };
  }

  let payload;
  try {
    payload = JSON.parse(event.body || '{}');
  } catch (e) {
    return { statusCode: 400, body: JSON.stringify({ error: 'Некорректный JSON в запросе.' }) };
  }

  const text = (payload.text || '').toString().trim();
  if (!text) {
    return { statusCode: 400, body: JSON.stringify({ error: 'Поле text пустое.' }) };
  }
  // Защита от слишком длинных запросов — экономим бесплатный лимит символов
  const safeText = text.slice(0, 600);

  try {
    const resp = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${VOICE_ID}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'xi-api-key': API_KEY,
        'Accept': 'audio/mpeg'
      },
      body: JSON.stringify({
        text: safeText,
        model_id: 'eleven_multilingual_v2',
        voice_settings: { stability: 0.5, similarity_boost: 0.8, style: 0.35, use_speaker_boost: true }
      })
    });

    if (!resp.ok) {
      const errText = await resp.text();
      let friendly = 'Не удалось получить озвучку от ElevenLabs.';
      if (resp.status === 401) friendly = 'Неверный API-ключ ElevenLabs.';
      if (resp.status === 429) friendly = 'Превышен бесплатный лимит ElevenLabs на этот месяц.';
      return { statusCode: resp.status, body: JSON.stringify({ error: friendly, details: errText }) };
    }

    const arrayBuffer = await resp.arrayBuffer();
    const base64Audio = Buffer.from(arrayBuffer).toString('base64');

    return {
      statusCode: 200,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ audio: base64Audio, mime: 'audio/mpeg' })
    };
  } catch (err) {
    return { statusCode: 500, body: JSON.stringify({ error: 'Серверная ошибка при обращении к ElevenLabs.', details: String(err) }) };
  }
};
