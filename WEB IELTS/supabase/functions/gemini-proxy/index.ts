// Supabase Edge Function: gemini-proxy
// Memanggil Gemini API secara aman dari sisi server menggunakan GEMINI_API_KEY
// sehingga pengguna tidak perlu memasukkan API key pribadi di browser.
//
// Secret yang diperlukan di Supabase Dashboard / CLI:
//   supabase secrets set GEMINI_API_KEY=AIzaSy...
//   supabase secrets set ALLOWED_ORIGIN=https://galangramaasyari-wq.github.io

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const ALLOWED_ORIGIN = Deno.env.get('ALLOWED_ORIGIN') || '*';
const DEFAULT_MODEL = 'gemini-2.5-flash';
const MAX_OUTPUT_TOKENS = 1400;
const MAX_MESSAGES = 20;

const corsHeaders = {
  'Access-Control-Allow-Origin': ALLOWED_ORIGIN,
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS'
};

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...corsHeaders,
      'Content-Type': 'application/json'
    }
  });
}

Deno.serve(async req => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed' }, 405);
  }

  const geminiApiKey = Deno.env.get('GEMINI_API_KEY');
  if (!geminiApiKey) {
    return jsonResponse({ error: 'GEMINI_API_KEY belum dikonfigurasi di Supabase Secrets.' }, 500);
  }

  // 1. Verifikasi JWT pengguna Supabase agar endpoint tidak disalahgunakan publik
  const authHeader = req.headers.get('Authorization') || '';
  if (!authHeader.startsWith('Bearer ')) {
    return jsonResponse({ error: 'Silakan login terlebih dahulu untuk menggunakan IELTS AI Coach.' }, 401);
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL') || '';
  const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY') || '';
  const supabase = createClient(supabaseUrl, supabaseAnonKey, {
    global: { headers: { Authorization: authHeader } }
  });

  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) {
    return jsonResponse({ error: 'Sesi login tidak valid atau sudah berakhir.' }, 401);
  }

  // 2. Parsing & validasi payload
  let payload: {
    model?: string;
    systemInstruction?: unknown;
    contents?: unknown[];
    generationConfig?: Record<string, unknown>;
  };

  try {
    payload = await req.json();
  } catch {
    return jsonResponse({ error: 'Body JSON tidak valid.' }, 400);
  }

  const rawModel = typeof payload.model === 'string' && payload.model.trim()
    ? payload.model.trim()
    : DEFAULT_MODEL;

  if (!/^gemini-[a-z0-9.-]+$/i.test(rawModel)) {
    return jsonResponse({ error: 'Format model Gemini tidak valid.' }, 400);
  }

  if (!Array.isArray(payload.contents) || payload.contents.length === 0) {
    return jsonResponse({ error: 'Field contents wajib berupa array pesan.' }, 400);
  }

  const trimmedContents = payload.contents.slice(-MAX_MESSAGES);
  const reqGen = payload.generationConfig || {};
  const maxTokens = Math.min(
    MAX_OUTPUT_TOKENS,
    Math.max(64, Number(reqGen.maxOutputTokens) || MAX_OUTPUT_TOKENS)
  );
  const temperature = Math.min(1.5, Math.max(0, Number(reqGen.temperature) || 0.7));

  const geminiBody = {
    ...(payload.systemInstruction ? { systemInstruction: payload.systemInstruction } : {}),
    contents: trimmedContents,
    generationConfig: {
      temperature,
      maxOutputTokens: maxTokens
    }
  };

  // 3. Teruskan permintaan ke Gemini REST API
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(rawModel)}:generateContent`;

  try {
    const upstream = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': geminiApiKey
      },
      body: JSON.stringify(geminiBody)
    });

    const data = await upstream.json();
    if (!upstream.ok) {
      return jsonResponse(
        { error: data?.error?.message || `HTTP ${upstream.status} dari Gemini API` },
        upstream.status
      );
    }

    return jsonResponse(data, 200);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Gagal menghubungi Gemini API.';
    return jsonResponse({ error: msg }, 502);
  }
});
