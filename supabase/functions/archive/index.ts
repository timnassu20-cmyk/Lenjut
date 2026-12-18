const corsHeaders = {
  "Access-Control-Allow-Origin": "https://raparaja43-star.github.io",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Cache-Control": "no-store",
};

const encoder = new TextEncoder();
const baseUrl = Deno.env.get("SUPABASE_URL");
const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
const archivePin = Deno.env.get("ARCHIVE_PIN");
const sessionSecret = Deno.env.get("ARCHIVE_SESSION_SECRET");
const maxVideoSize = 20 * 1024 * 1024;
const allowedVideoTypes = new Set(["video/mp4", "video/webm", "video/quicktime", "video/3gpp"]);

function response(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function bytesToBase64Url(bytes: Uint8Array) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}

async function hmac(value: string) {
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(sessionSecret!),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  return bytesToBase64Url(new Uint8Array(await crypto.subtle.sign("HMAC", key, encoder.encode(value))));
}

async function hash(value: string) {
  return new Uint8Array(await crypto.subtle.digest("SHA-256", encoder.encode(value)));
}

function constantTimeEqual(a: Uint8Array, b: Uint8Array) {
  if (a.length !== b.length) return false;
  let difference = 0;
  for (let i = 0; i < a.length; i++) difference |= a[i] ^ b[i];
  return difference === 0;
}

async function checkPin(pin: string) {
  return constantTimeEqual(await hash(pin), await hash(archivePin!));
}

async function makeSession() {
  const payload = `${Math.floor(Date.now() / 1000) + 3600}.${crypto.randomUUID()}`;
  return `${payload}.${await hmac(payload)}`;
}

async function isValidSession(token: string) {
  const parts = token.split(".");
  if (parts.length !== 3 || !/^\d+$/.test(parts[0])) return false;
  const payload = `${parts[0]}.${parts[1]}`;
  if (Number(parts[0]) < Math.floor(Date.now() / 1000)) return false;
  const expected = await hmac(payload);
  return constantTimeEqual(encoder.encode(expected), encoder.encode(parts[2]));
}

function getRoomPassword(value: unknown) {
  const password = typeof value === "string" ? value.trim() : "";
  if (password.length < 12 || password.length > 128) {
    throw new Error("Sandi ruang rahasia harus 12–128 karakter.");
  }
  return password;
}

async function deriveRoomPasswordHash(password: string, salt: Uint8Array) {
  const key = await crypto.subtle.importKey("raw", encoder.encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", salt, iterations: 310_000, hash: "SHA-256" },
    key,
    256,
  );
  return bytesToBase64Url(new Uint8Array(bits));
}

function decodeBase64Url(value: string) {
  const base64 = value.replaceAll("-", "+").replaceAll("_", "/");
  return Uint8Array.from(atob(base64.padEnd(Math.ceil(base64.length / 4) * 4, "=")), (character) => character.charCodeAt(0));
}

async function makeSecretRoomSession(roomId: string) {
  const payload = `${roomId}.${Math.floor(Date.now() / 1000) + 3600}.${crypto.randomUUID()}`;
  return `${payload}.${await hmac(`secret-room-session:${payload}`)}`;
}

async function getSecretRoomId(token: string) {
  const parts = token.split(".");
  if (parts.length !== 4 || !/^[0-9a-f-]{36}$/i.test(parts[0]) || !/^\d+$/.test(parts[1])) return null;
  if (Number(parts[1]) < Math.floor(Date.now() / 1000)) return null;
  const payload = `${parts[0]}.${parts[1]}.${parts[2]}`;
  const expected = await hmac(`secret-room-session:${payload}`);
  return constantTimeEqual(encoder.encode(expected), encoder.encode(parts[3])) ? parts[0] : null;
}

function serviceHeaders(extra: Record<string, string> = {}) {
  return { apikey: serviceKey!, Authorization: `Bearer ${serviceKey!}`, ...extra };
}

async function rest(path: string, init: RequestInit = {}) {
  const headers = new Headers(init.headers);
  headers.set("apikey", serviceKey!);
  headers.set("Authorization", `Bearer ${serviceKey!}`);
  if (!headers.has("Content-Type") && init.body) headers.set("Content-Type", "application/json");
  const result = await fetch(`${baseUrl}/rest/v1/${path}`, { ...init, headers });
  if (!result.ok) {
    let message = "Penyimpanan arsip gagal memproses permintaan.";
    try {
      const error = await result.json();
      if (typeof error.message === "string") message = error.message;
    } catch {
      // Keep the generic storage error when the service response is not JSON.
    }
    throw new Error(message);
  }
  if (result.status === 204) return null;
  return await result.json();
}

async function storageSignedUrl(objectName: string) {
  const result = await fetch(`${baseUrl}/storage/v1/object/sign/kenangan/${encodeURIComponent(objectName)}`, {
    method: "POST",
    headers: serviceHeaders({ "Content-Type": "application/json" }),
    body: JSON.stringify({ expiresIn: 3600 }),
  });
  if (!result.ok) throw new Error("Tidak dapat membuat tautan media privat.");
  const data = await result.json();
  const path = data.signedURL ?? data.signedUrl;
  if (typeof path !== "string") throw new Error("Tautan media tidak valid.");
  return path.startsWith("http") ? path : `${baseUrl}/storage/v1${path}`;
}

function validVideoSignature(video: Uint8Array, contentType: string) {
  if (contentType === "video/webm") {
    return video.length >= 4 && video[0] === 0x1a && video[1] === 0x45 && video[2] === 0xdf && video[3] === 0xa3;
  }
  if (contentType === "video/mp4" || contentType === "video/quicktime" || contentType === "video/3gpp") {
    return video.length >= 12
      && video[4] === 0x66 && video[5] === 0x74 && video[6] === 0x79 && video[7] === 0x70;
  }
  return false;
}

async function uploadVideo(body: Record<string, unknown>, roomId: string | null = null) {
  const caption = typeof body.caption === "string" ? body.caption.trim() : "";
  const contentType = typeof body.contentType === "string" ? body.contentType.toLowerCase() : "";
  const video = body.video instanceof Uint8Array ? body.video : new Uint8Array();
  if (caption.length > 200) return response({ error: "Caption video maksimal 200 karakter." }, 400);
  if (!allowedVideoTypes.has(contentType)) return response({ error: "Format video harus MP4, WebM, MOV, atau 3GP." }, 415);
  if (!video.length || video.length > maxVideoSize || !validVideoSignature(video, contentType)) {
    return response({ error: "Video tidak valid atau ukurannya melebihi 20 MB." }, 400);
  }

  let reservations: { id: string; object_name: string }[];
  try {
    reservations = roomId
      ? await rest("rpc/archive_reserve_secret_room_video", {
        method: "POST",
        body: JSON.stringify({ p_room_id: roomId, p_caption: caption, p_content_type: contentType }),
      })
      : await rest("rpc/archive_reserve_video", {
        method: "POST",
        body: JSON.stringify({ p_caption: caption, p_content_type: contentType }),
      });
  } catch (error) {
    if (error instanceof Error && error.message.includes("maksimal 5 video")) {
      return response({ error: error.message }, 409);
    }
    throw error;
  }
  const reservation = reservations[0];
  if (!reservation) throw new Error("Tidak dapat menyiapkan penyimpanan video.");
  const table = roomId ? "secret_room_videos" : "archive_videos";

  try {
    const uploaded = await fetch(
      `${baseUrl}/storage/v1/object/kenangan/${encodeURIComponent(reservation.object_name)}`,
      {
        method: "POST",
        headers: serviceHeaders({ "Content-Type": contentType, "x-upsert": "false" }),
        body: video,
      },
    );
    if (!uploaded.ok) throw new Error(`Upload video gagal (${uploaded.status}).`);
  } catch (error) {
    await rest(`${table}?id=eq.${encodeURIComponent(reservation.id)}`, { method: "DELETE" });
    throw error;
  }

  return response({
    ok: true,
    video: {
      id: reservation.id,
      object_name: reservation.object_name,
      caption,
      content_type: contentType,
      videoUrl: await storageSignedUrl(reservation.object_name),
    },
  });
}

function getIp(request: Request) {
  return request.headers.get("x-forwarded-for")?.split(",")[0]?.trim()
    || request.headers.get("cf-connecting-ip")
    || "unknown";
}

async function getIpHash(request: Request) {
  return bytesToBase64Url(await hmac(`archive-ip:${getIp(request)}`));
}

async function unlock(request: Request, body: Record<string, unknown>) {
  const pin = typeof body.pin === "string" ? body.pin : "";
  if (!/^\d{6}$/.test(pin)) return response({ error: "PIN harus terdiri dari 6 angka." }, 400);
  const ipHash = await getIpHash(request);
  const blocked = await rest("rpc/archive_ip_is_blocked", {
    method: "POST",
    body: JSON.stringify({ p_ip_hash: ipHash }),
  });
  if (blocked === true) return response({ error: "Terlalu banyak percobaan. Coba lagi setelah 15 menit." }, 429);

  if (!await checkPin(pin)) {
    await rest("rpc/archive_record_pin_failure", {
      method: "POST",
      body: JSON.stringify({ p_ip_hash: ipHash }),
    });
    return response({ error: "PIN tidak cocok." }, 401);
  }

  await rest("rpc/archive_clear_pin_failures", {
    method: "POST",
    body: JSON.stringify({ p_ip_hash: ipHash }),
  });
  return response({ session: await makeSession() });
}

async function handleSecretRoom(request: Request, body: Record<string, unknown>) {
  if (body.action === "secret_room_create") {
    let password: string;
    try {
      password = getRoomPassword(body.password);
    } catch (error) {
      return response({ error: error instanceof Error ? error.message : "Sandi tidak valid." }, 400);
    }

    const passwordKey = await hmac(`secret-room-password:${password}`);
    const existing = await rest(`secret_rooms?password_key=eq.${encodeURIComponent(passwordKey)}&select=id`);
    if (existing.length) {
      return response({ error: "Ruang dengan sandi ini sudah ada. Gunakan Buka Ruang untuk masuk." }, 409);
    }

    const salt = crypto.getRandomValues(new Uint8Array(16));
    let rows: { id: string }[];
    try {
      rows = await rest("secret_rooms?select=id", {
        method: "POST",
        headers: { Prefer: "return=representation" },
        body: JSON.stringify({
          password_key: passwordKey,
          password_salt: bytesToBase64Url(salt),
          password_hash: await deriveRoomPasswordHash(password, salt),
        }),
      });
    } catch (error) {
      if (error instanceof Error && error.message.includes("duplicate key")) {
        return response({ error: "Ruang dengan sandi ini sudah ada. Gunakan Buka Ruang untuk masuk." }, 409);
      }
      throw error;
    }
    const room = rows[0] as { id: string } | undefined;
    if (!room) throw new Error("Ruang rahasia gagal dibuat.");
    return response({ session: await makeSecretRoomSession(room.id) }, 201);
  }

  if (body.action === "secret_room_unlock") {
    let password: string;
    try {
      password = getRoomPassword(body.password);
    } catch (error) {
      return response({ error: error instanceof Error ? error.message : "Sandi tidak valid." }, 400);
    }

    const ipHash = await getIpHash(request);
    const blocked = await rest("rpc/archive_ip_is_blocked", {
      method: "POST",
      body: JSON.stringify({ p_ip_hash: ipHash }),
    });
    if (blocked === true) return response({ error: "Terlalu banyak percobaan. Coba lagi setelah 15 menit." }, 429);

    const passwordKey = await hmac(`secret-room-password:${password}`);
    const rows = await rest(
      `secret_rooms?password_key=eq.${encodeURIComponent(passwordKey)}&select=id,password_salt,password_hash`,
    );
    const room = rows[0] as { id: string; password_salt: string; password_hash: string } | undefined;
    const derivedHash = await deriveRoomPasswordHash(
      password,
      room ? decodeBase64Url(room.password_salt) : new Uint8Array(16),
    );
    const matches = Boolean(room && constantTimeEqual(encoder.encode(derivedHash), encoder.encode(room.password_hash)));
    if (!matches || !room) {
      await rest("rpc/archive_record_pin_failure", {
        method: "POST",
        body: JSON.stringify({ p_ip_hash: ipHash }),
      });
      return response({ error: "Ruang tidak ditemukan atau sandi salah." }, 401);
    }

    await rest("rpc/archive_clear_pin_failures", {
      method: "POST",
      body: JSON.stringify({ p_ip_hash: ipHash }),
    });
    return response({ session: await makeSecretRoomSession(room.id) });
  }

  const token = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "";
  const roomId = await getSecretRoomId(token);
  if (!roomId) return response({ error: "Sesi ruang rahasia berakhir. Masukkan sandi lagi." }, 401);

  switch (body.action) {
    case "secret_room_list": {
      const stories = await rest(
        `secret_room_stories?room_id=eq.${roomId}&select=id,title,body,created_at&order=created_at.desc`,
      );
      const photos = await rest(
        `secret_room_photos?room_id=eq.${roomId}&select=id,object_name,caption,created_at&order=created_at.desc`,
      );
      const videos = await rest(
        `secret_room_videos?room_id=eq.${roomId}&select=id,object_name,caption,content_type,created_at&order=created_at.desc`,
      );
      const signedPhotos = await Promise.all(photos.map(async (photo: {
        id: string;
        object_name: string;
        caption: string;
        created_at: string;
      }) => ({ ...photo, photoUrl: await storageSignedUrl(photo.object_name) })));
      const signedVideos = await Promise.all(videos.map(async (video: {
        id: string;
        object_name: string;
        caption: string;
        content_type: string;
        created_at: string;
      }) => ({ ...video, videoUrl: await storageSignedUrl(video.object_name) })));
      return response({ stories, photos: signedPhotos, videos: signedVideos });
    }
    case "secret_room_story_create": {
      const title = typeof body.title === "string" ? body.title.trim() : "";
      const story = typeof body.body === "string" ? body.body.trim() : "";
      if (!title || title.length > 100 || !story || story.length > 5000) {
        return response({ error: "Judul wajib diisi (maks. 100 karakter) dan cerita maksimal 5.000 karakter." }, 400);
      }
      const rows = await rest("secret_room_stories?select=id,title,body,created_at", {
        method: "POST",
        headers: { Prefer: "return=representation" },
        body: JSON.stringify({ room_id: roomId, title, body: story }),
      });
      return response({ story: rows[0] }, 201);
    }
    case "secret_room_story_delete": {
      const id = typeof body.id === "string" ? body.id : "";
      if (!/^[0-9a-f-]{36}$/i.test(id)) return response({ error: "ID cerita tidak valid." }, 400);
      await rest(
        `secret_room_stories?id=eq.${encodeURIComponent(id)}&room_id=eq.${roomId}`,
        { method: "DELETE" },
      );
      return response({ ok: true });
    }
    case "secret_room_photo_upload": {
      const caption = typeof body.caption === "string" ? body.caption.trim() : "";
      if (caption.length > 200) return response({ error: "Caption foto maksimal 200 karakter." }, 400);
      const image = body.image instanceof Uint8Array ? body.image : new Uint8Array();
      if (image.length > 8 * 1024 * 1024 || image[0] !== 0xff || image[1] !== 0xd8 || image[2] !== 0xff) {
        return response({ error: "Pilih foto JPEG dengan ukuran maksimal 8 MB." }, 400);
      }
      let reservations: { id: string; object_name: string }[];
      try {
        reservations = await rest("rpc/archive_reserve_secret_room_photo", {
          method: "POST",
          body: JSON.stringify({ p_room_id: roomId, p_caption: caption }),
        });
      } catch (error) {
        if (error instanceof Error && error.message.includes("maksimal 20 foto")) {
          return response({ error: error.message }, 409);
        }
        throw error;
      }
      const reservation = reservations[0] as { id: string; object_name: string } | undefined;
      if (!reservation) throw new Error("Tidak dapat menyiapkan penyimpanan foto.");
      try {
        const uploaded = await fetch(
          `${baseUrl}/storage/v1/object/kenangan/${encodeURIComponent(reservation.object_name)}`,
          {
            method: "POST",
            headers: serviceHeaders({ "Content-Type": "image/jpeg", "x-upsert": "false" }),
            body: image,
          },
        );
        if (!uploaded.ok) throw new Error(`Upload foto privat gagal (${uploaded.status}).`);
      } catch (error) {
        await rest(`secret_room_photos?id=eq.${encodeURIComponent(reservation.id)}`, { method: "DELETE" });
        throw error;
      }
      return response({
        ok: true,
        photo: {
          id: reservation.id,
          object_name: reservation.object_name,
          caption,
          photoUrl: await storageSignedUrl(reservation.object_name),
        },
      });
    }
    case "secret_room_photo_delete": {
      const id = typeof body.id === "string" ? body.id : "";
      if (!/^[0-9a-f-]{36}$/i.test(id)) return response({ error: "ID foto tidak valid." }, 400);
      const rows = await rest(
        `secret_room_photos?id=eq.${encodeURIComponent(id)}&room_id=eq.${roomId}&select=object_name`,
      );
      if (!rows.length) return response({ error: "Foto tidak ditemukan." }, 404);
      const removed = await fetch(
        `${baseUrl}/storage/v1/object/kenangan/${encodeURIComponent(rows[0].object_name)}`,
        { method: "DELETE", headers: serviceHeaders() },
      );
      if (!removed.ok) throw new Error("Foto gagal dihapus dari penyimpanan.");
      await rest(
        `secret_room_photos?id=eq.${encodeURIComponent(id)}&room_id=eq.${roomId}`,
        { method: "DELETE" },
      );
      return response({ ok: true });
    }
    case "secret_room_video_upload":
      return await uploadVideo(body, roomId);
    case "secret_room_video_delete": {
      const id = typeof body.id === "string" ? body.id : "";
      if (!/^[0-9a-f-]{36}$/i.test(id)) return response({ error: "ID video tidak valid." }, 400);
      const rows = await rest(
        `secret_room_videos?id=eq.${encodeURIComponent(id)}&room_id=eq.${roomId}&select=object_name`,
      );
      if (!rows.length) return response({ error: "Video tidak ditemukan." }, 404);
      const removed = await fetch(
        `${baseUrl}/storage/v1/object/kenangan/${encodeURIComponent(rows[0].object_name)}`,
        { method: "DELETE", headers: serviceHeaders() },
      );
      if (!removed.ok) throw new Error("Video gagal dihapus dari penyimpanan.");
      await rest(
        `secret_room_videos?id=eq.${encodeURIComponent(id)}&room_id=eq.${roomId}`,
        { method: "DELETE" },
      );
      return response({ ok: true });
    }
    default:
      return response({ error: "Permintaan ruang rahasia tidak dikenal." }, 400);
  }
}

async function handleAuthorized(request: Request, body: Record<string, unknown>) {
  const token = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "";
  if (!await isValidSession(token)) return response({ error: "Sesi arsip berakhir. Masukkan PIN lagi." }, 401);

  switch (body.action) {
    case "list": {
      const stories = await rest("archive_stories?select=id,title,body,created_at&order=created_at.desc");
      const photos = await rest("archive_photos?select=id,object_name,caption,created_at&order=created_at.desc");
      const videos = await rest("archive_videos?select=id,object_name,caption,content_type,created_at&order=created_at.desc");
      const signedPhotos = await Promise.all(photos.map(async (photo: {
        id: string;
        object_name: string;
        caption: string;
        created_at: string;
      }) => ({ ...photo, photoUrl: await storageSignedUrl(photo.object_name) })));
      const signedVideos = await Promise.all(videos.map(async (video: {
        id: string;
        object_name: string;
        caption: string;
        content_type: string;
        created_at: string;
      }) => ({ ...video, videoUrl: await storageSignedUrl(video.object_name) })));
      return response({ stories, photos: signedPhotos, videos: signedVideos });
    }
    case "create": {
      const title = typeof body.title === "string" ? body.title.trim() : "";
      const story = typeof body.body === "string" ? body.body.trim() : "";
      if (!title || title.length > 100 || !story || story.length > 5000) {
        return response({ error: "Judul wajib diisi (maks. 100 karakter) dan cerita maksimal 5.000 karakter." }, 400);
      }
      const rows = await rest("archive_stories?select=id,title,body,created_at", {
        method: "POST",
        headers: { Prefer: "return=representation" },
        body: JSON.stringify({ title, body: story }),
      });
      return response({ story: rows[0] }, 201);
    }
    case "delete": {
      const id = typeof body.id === "string" ? body.id : "";
      if (!/^[0-9a-f-]{36}$/i.test(id)) return response({ error: "ID cerita tidak valid." }, 400);
      await rest(`archive_stories?id=eq.${encodeURIComponent(id)}`, { method: "DELETE" });
      return response({ ok: true });
    }
    case "delete_photo": {
      const id = typeof body.id === "string" ? body.id : "";
      if (!/^[0-9a-f-]{36}$/i.test(id)) return response({ error: "ID foto tidak valid." }, 400);
      const rows = await rest(`archive_photos?id=eq.${encodeURIComponent(id)}&select=object_name`);
      if (!rows.length) return response({ error: "Foto tidak ditemukan." }, 404);
      const removed = await fetch(
        `${baseUrl}/storage/v1/object/kenangan/${encodeURIComponent(rows[0].object_name)}`,
        { method: "DELETE", headers: serviceHeaders() },
      );
      if (!removed.ok) throw new Error("Foto gagal dihapus dari penyimpanan.");
      await rest(`archive_photos?id=eq.${encodeURIComponent(id)}`, { method: "DELETE" });
      return response({ ok: true });
    }
    case "video_upload":
      return await uploadVideo(body);
    case "video_delete": {
      const id = typeof body.id === "string" ? body.id : "";
      if (!/^[0-9a-f-]{36}$/i.test(id)) return response({ error: "ID video tidak valid." }, 400);
      const rows = await rest(`archive_videos?id=eq.${encodeURIComponent(id)}&select=object_name`);
      if (!rows.length) return response({ error: "Video tidak ditemukan." }, 404);
      const removed = await fetch(
        `${baseUrl}/storage/v1/object/kenangan/${encodeURIComponent(rows[0].object_name)}`,
        { method: "DELETE", headers: serviceHeaders() },
      );
      if (!removed.ok) throw new Error("Video gagal dihapus dari penyimpanan.");
      await rest(`archive_videos?id=eq.${encodeURIComponent(id)}`, { method: "DELETE" });
      return response({ ok: true });
    }
    case "upload": {
      const caption = typeof body.caption === "string" ? body.caption.trim() : "";
      if (caption.length > 200) return response({ error: "Caption foto maksimal 200 karakter." }, 400);
      let image: Uint8Array;
      if (body.image instanceof Uint8Array) {
        image = body.image;
      } else {
        const encoded = typeof body.image === "string" ? body.image : "";
        if (!encoded || encoded.length > 11_200_000) return response({ error: "Foto kosong atau lebih besar dari 8 MB." }, 400);
        try {
          image = Uint8Array.from(atob(encoded), (character) => character.charCodeAt(0));
        } catch {
          return response({ error: "Format data foto tidak valid." }, 400);
        }
      }
      if (image.length > 8 * 1024 * 1024 || image[0] !== 0xff || image[1] !== 0xd8 || image[2] !== 0xff) {
        return response({ error: "Pilih foto JPEG dengan ukuran maksimal 8 MB." }, 400);
      }
      let reservations: { id: string; object_name: string }[];
      try {
        reservations = await rest("rpc/archive_reserve_photo", {
          method: "POST",
          body: JSON.stringify({ p_caption: caption }),
        });
      } catch (error) {
        if (error instanceof Error && error.message.includes("batas maksimal 20 foto")) {
          return response({ error: error.message }, 409);
        }
        throw error;
      }
      const reservation = reservations[0];
      if (!reservation) throw new Error("Tidak dapat menyiapkan penyimpanan foto.");
      try {
        const uploaded = await fetch(`${baseUrl}/storage/v1/object/kenangan/${encodeURIComponent(reservation.object_name)}`, {
          method: "POST",
          headers: serviceHeaders({ "Content-Type": "image/jpeg", "x-upsert": "false" }),
          body: image,
        });
        if (!uploaded.ok) {
          let detail = "";
          try {
            const uploadedError = await uploaded.json();
            detail = typeof uploadedError.message === "string" ? ` ${uploadedError.message}` : "";
          } catch {
            // Keep the storage error generic if Supabase returns a non-JSON response.
          }
          throw new Error(`Upload foto privat gagal (${uploaded.status}).${detail}`);
        }
      } catch (error) {
        await rest(`archive_photos?id=eq.${encodeURIComponent(reservation.id)}`, { method: "DELETE" });
        throw error;
      }
      return response({
        ok: true,
        photo: {
          id: reservation.id,
          object_name: reservation.object_name,
          caption,
          photoUrl: await storageSignedUrl(reservation.object_name),
        },
      });
    }
    default:
      return response({ error: "Permintaan arsip tidak dikenal." }, 400);
  }
}

Deno.serve(async (request: Request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (request.headers.get("origin") && request.headers.get("origin") !== corsHeaders["Access-Control-Allow-Origin"]) {
    return response({ error: "Origin tidak diizinkan." }, 403);
  }
  if (request.method !== "POST") return response({ error: "Metode tidak diizinkan." }, 405);
  if (!baseUrl || !serviceKey || !archivePin || !sessionSecret || sessionSecret.length < 32) {
    return response({ error: "Layanan arsip belum dikonfigurasi." }, 503);
  }

  const contentLength = Number(request.headers.get("content-length") ?? 0);
  if (contentLength > maxVideoSize + 1_000_000) return response({ error: "Permintaan terlalu besar." }, 413);

  let body: Record<string, unknown>;
  try {
    const action = new URL(request.url).searchParams.get("action");
    if (action === "upload" || action === "secret_room_photo_upload") {
      if (request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "image/jpeg") {
        return response({ error: "Format unggahan harus JPEG." }, 415);
      }
      body = {
        action,
        caption: new URL(request.url).searchParams.get("caption") ?? "",
        image: new Uint8Array(await request.arrayBuffer()),
      };
    } else if (action === "video_upload" || action === "secret_room_video_upload") {
      const contentType = new URL(request.url).searchParams.get("contentType")?.toLowerCase() ?? "";
      if (!allowedVideoTypes.has(contentType) || request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== contentType) {
        return response({ error: "Format video harus MP4, WebM, MOV, atau 3GP." }, 415);
      }
      body = {
        action,
        caption: new URL(request.url).searchParams.get("caption") ?? "",
        contentType,
        video: new Uint8Array(await request.arrayBuffer()),
      };
    } else {
      body = await request.json();
    }
  } catch {
    return response({ error: "Format permintaan tidak valid." }, 400);
  }

  try {
    if (body.action === "unlock") return await unlock(request, body);
    if (typeof body.action === "string" && body.action.startsWith("secret_room_")) {
      return await handleSecretRoom(request, body);
    }
    return await handleAuthorized(request, body);
  } catch (error) {
    console.error("Archive request failed", error);
    return response({ error: error instanceof Error ? error.message : "Permintaan arsip gagal." }, 500);
  }
});
