// netlify/functions/scan.js
// Серверная функция-прокси к DeepSeek (vision) для распознавания матча с фото экрана.
// API-ключ хранится только здесь, как переменная окружения Netlify (DEEPSEEK_API_KEY).

exports.handler = async function (event) {
  if (event.httpMethod !== 'POST') {
    return { statusCode: 405, body: 'Method Not Allowed' };
  }

  const API_KEY = process.env.DEEPSEEK_API_KEY;
  if (!API_KEY) {
    return {
      statusCode: 500,
      body: JSON.stringify({ error: 'DEEPSEEK_API_KEY не настроен на сервере. Добавьте его в Netlify → Site settings → Environment variables.' })
    };
  }

  let payload;
  try {
    payload = JSON.parse(event.body || '{}');
  } catch (e) {
    return { statusCode: 400, body: JSON.stringify({ error: 'Некорректный JSON в запросе.' }) };
  }

  const imageDataUrl = (payload.image || '').toString();
  if (!imageDataUrl.startsWith('data:image/')) {
    return { statusCode: 400, body: JSON.stringify({ error: 'Поле image должно быть data URL изображения.' }) };
  }

  const prompt = `На фото — кадр спортивной трансляции (экран телевизора). Определи: 1) вид спорта (один из: football, tennis, basketball, hockey, cs2 — выбери наиболее похожий, если неточно — football), 2) название команды/игрока 1, 3) название команды/игрока 2. Если на фото не видно спортивной трансляции или невозможно определить команды — верни team1 и team2 как пустые строки. Ответь ТОЛЬКО в формате JSON без каких-либо пояснений: {"sport":"...","team1":"...","team2":"..."}`;

  try {
    const resp = await fetch('https://api.deepseek.com/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${API_KEY}`
      },
      body: JSON.stringify({
        model: 'deepseek-v4-flash',
        messages: [
          {
            role: 'user',
            content: [
              { type: 'image_url', image_url: { url: imageDataUrl } },
              { type: 'text', text: prompt }
            ]
          }
        ],
        response_format: { type: 'json_object' },
        stream: false
      })
    });

    if (!resp.ok) {
      const errText = await resp.text();
      let friendly = 'Не удалось распознать изображение.';
      if (resp.status === 401) friendly = 'Неверный API-ключ DeepSeek.';
      if (resp.status === 429) friendly = 'Превышен лимит запросов DeepSeek.';
      return { statusCode: resp.status, body: JSON.stringify({ error: friendly, details: errText }) };
    }

    const data = await resp.json();
    const raw = data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content;
    let parsed;
    try {
      parsed = JSON.parse(raw);
    } catch (e) {
      return { statusCode: 502, body: JSON.stringify({ error: 'Модель вернула не-JSON ответ.', details: raw }) };
    }

    return {
      statusCode: 200,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sport: parsed.sport || 'football',
        team1: parsed.team1 || '',
        team2: parsed.team2 || ''
      })
    };
  } catch (err) {
    return { statusCode: 500, body: JSON.stringify({ error: 'Серверная ошибка при обращении к DeepSeek.', details: String(err) }) };
  }
};
