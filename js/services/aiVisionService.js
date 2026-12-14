const SPINE_PROMPT = `És um especialista em catalogação bibliográfica. Analisa esta fotografia de uma estante ou pilha de livros (lombadas visíveis).
Identifica TODOS os livros legíveis na imagem, da esquerda para a direita (ou de cima para baixo se estiverem empilhados na horizontal).
As lombadas têm frequentemente texto rodado a 90° ou -90°. Lê com atenção títulos, subtítulos, autores e editoras.

Responde EXCLUSIVAMENTE com um array JSON válido (sem texto antes ou depois), onde cada elemento tem exatamente estas chaves:
- "title": string (título do livro, limpo e bem capitalizado)
- "author": string (nome do autor, ou "" se não estiver visível/legível na lombada)
- "publisher": string (editora, ou "" se não for visível)
- "language": string (código ISO curto como "pt", "en", "es", "fr", ou "")
- "confidence": "high" | "medium" | "low" (nível de certeza da leitura)

Se não conseguires identificar nenhum livro legível, responde com [].`;

/**
 * Compress and resize an image File/Blob in the browser using Canvas.
 * Keeps mobile camera photos fast to upload and well within API limits.
 */
export async function compressImageToBase64(file, maxDimension = 1600, quality = 0.85) {
  const bitmap = await createImageBitmap(file);
  let { width, height } = bitmap;

  if (width > maxDimension || height > maxDimension) {
    const ratio = Math.min(maxDimension / width, maxDimension / height);
    width = Math.round(width * ratio);
    height = Math.round(height * ratio);
  }

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  ctx.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();

  const dataUrl = canvas.toDataURL('image/jpeg', quality);
  const base64 = dataUrl.split(',')[1];
  return { base64, mimeType: 'image/jpeg', dataUrl, width, height };
}

function extractJsonArray(rawText) {
  if (!rawText) return [];
  const cleaned = rawText
    .replace(/```json\s*/gi, '')
    .replace(/```\s*/g, '')
    .trim();

  const start = cleaned.indexOf('[');
  const end = cleaned.lastIndexOf(']');
  if (start === -1 || end === -1 || end < start) {
    throw new Error('A resposta da IA não continha uma lista JSON válida.');
  }

  const parsed = JSON.parse(cleaned.slice(start, end + 1));
  if (!Array.isArray(parsed)) {
    throw new Error('O formato devolvido pela IA não é um array.');
  }

  return parsed
    .filter((item) => item && typeof item.title === 'string' && item.title.trim().length > 0)
    .map((item) => ({
      title: item.title.trim(),
      author: typeof item.author === 'string' ? item.author.trim() : '',
      publisher: typeof item.publisher === 'string' ? item.publisher.trim() : '',
      language: typeof item.language === 'string' ? item.language.trim() : '',
      confidence: ['high', 'medium', 'low'].includes(item.confidence) ? item.confidence : 'medium'
    }));
}

export function resolveGeminiModel(model = '') {
  const normalized = model.trim().replace(/^models\//, '');
  return !normalized || /^gemini-(?:1\.5|2\.0)(?:-|$)/i.test(normalized)
    ? 'gemini-3.5-flash-lite'
    : normalized;
}

async function callGeminiModel({ base64, mimeType, apiKey, model }) {
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;

  const response = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [
        {
          parts: [
            { text: SPINE_PROMPT },
            {
              inline_data: {
                mime_type: mimeType,
                data: base64
              }
            }
          ]
        }
      ],
      generationConfig: {
        temperature: 0.1,
        responseMimeType: 'application/json'
      }
    })
  });

  if (!response.ok) {
    const errBody = await response.json().catch(() => ({}));
    const msg = errBody?.error?.message || `Erro HTTP ${response.status}`;
    const err = new Error(`Gemini API (${model}): ${msg}`);
    err.status = response.status;
    throw err;
  }

  const data = await response.json();
  const text = data?.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('\n');
  return extractJsonArray(text);
}

async function listAvailableFlashModels(apiKey) {
  try {
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(apiKey)}`);
    if (!res.ok) return [];
    const data = await res.json();
    return (data.models || [])
      .filter((m) =>
        Array.isArray(m.supportedGenerationMethods)
        && m.supportedGenerationMethods.includes('generateContent')
        && /gemini.*flash/i.test(m.name)
        && !/tts|audio|live|embedding/i.test(m.name)
      )
      .map((m) => m.name.replace(/^models\//, ''))
      .sort((a, b) => b.localeCompare(a));
  } catch {
    return [];
  }
}

async function analyzeWithGemini({ base64, mimeType, apiKey, model = 'gemini-3.5-flash-lite' }) {
  const fallbackOrder = [resolveGeminiModel(model), 'gemini-3.5-flash-lite', 'gemini-2.5-flash', 'gemini-2.5-flash-lite']
    .filter((m, idx, arr) => Boolean(m) && arr.indexOf(m) === idx);

  let lastError = null;
  const tried = new Set();

  const tryCandidate = async (candidate) => {
    tried.add(candidate);
    return callGeminiModel({ base64, mimeType, apiKey, model: candidate });
  };

  for (let i = 0; i < fallbackOrder.length; i++) {
    const candidate = fallbackOrder[i];
    try {
      return await tryCandidate(candidate);
    } catch (err) {
      lastError = err;
      const shouldRetryNext = [400, 404, 429, 503].includes(err.status)
        || /high demand|overloaded|unavailable|quota|no longer available|not found/i.test(err.message);
      if (!shouldRetryNext) {
        throw err;
      }
      await new Promise((r) => setTimeout(r, 600));
    }
  }

  // Dynamic discovery fallback in case static model names are retired or busy
  const dynamicModels = (await listAvailableFlashModels(apiKey)).filter((m) => !tried.has(m));
  for (const candidate of dynamicModels.slice(0, 3)) {
    try {
      return await tryCandidate(candidate);
    } catch (err) {
      lastError = err;
    }
  }

  throw lastError || new Error('Gemini API: nenhum modelo disponível neste momento.');
}

async function analyzeWithOpenAI({ base64, mimeType, apiKey, model = 'gpt-4o-mini' }) {
  const response = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`
    },
    body: JSON.stringify({
      model,
      temperature: 0.1,
      messages: [
        {
          role: 'user',
          content: [
            { type: 'text', text: SPINE_PROMPT },
            {
              type: 'image_url',
              image_url: {
                url: `data:${mimeType};base64,${base64}`,
                detail: 'high'
              }
            }
          ]
        }
      ]
    })
  });

  if (!response.ok) {
    const errBody = await response.json().catch(() => ({}));
    const msg = errBody?.error?.message || `Erro HTTP ${response.status}`;
    throw new Error(`OpenAI API: ${msg}`);
  }

  const data = await response.json();
  const text = data?.choices?.[0]?.message?.content || '';
  return extractJsonArray(text);
}

/**
 * Analyze a bookshelf/spine image using the configured AI provider.
 */
export async function analyzeSpinesImage({ base64, mimeType, provider, apiKey, model }) {
  if (!apiKey || !apiKey.trim()) {
    throw new Error('Configura primeiro a tua API Key nas Definições.');
  }

  if (provider === 'openai') {
    return analyzeWithOpenAI({ base64, mimeType, apiKey: apiKey.trim(), model: model || 'gpt-4o-mini' });
  }

  return analyzeWithGemini({ base64, mimeType, apiKey: apiKey.trim(), model: model || 'gemini-3.5-flash-lite' });
}
