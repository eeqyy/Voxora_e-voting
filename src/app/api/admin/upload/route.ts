import { NextResponse } from 'next/server';
import { requireAdminUser } from '@/lib/auth/admin-guard';
import { createAdminSupabase } from '@/lib/supabase/admin';
import { forbiddenAdminResponse, mapPostgresError } from '@/lib/admin-helpers';
import {
  MAX_UPLOAD_SIZE_BYTES,
  uuidSchema,
  validateImageUploadBytes,
} from '@/lib/validation';

const CONTINGENT_PHOTOS_BUCKET = 'contingent-photos';

function isFileLike(value: FormDataEntryValue | null): value is File {
  return (
    value !== null &&
    typeof value === 'object' &&
    typeof (value as File).arrayBuffer === 'function' &&
    typeof (value as File).size === 'number' &&
    typeof (value as File).type === 'string'
  );
}

export async function POST(request: Request) {
  const admin = await requireAdminUser();
  if (!admin) {
    return forbiddenAdminResponse();
  }

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return NextResponse.json(
      { error: 'Expected multipart/form-data payload' },
      { status: 400 }
    );
  }

  const rawEventId = formData.get('eventId');
  const eventIdResult = uuidSchema.safeParse(rawEventId);
  if (!eventIdResult.success) {
    return NextResponse.json(
      { error: 'Valid eventId UUID is required' },
      { status: 400 }
    );
  }

  const fileEntry = formData.get('file');
  if (!isFileLike(fileEntry)) {
    return NextResponse.json(
      { error: 'Image file field is required' },
      { status: 400 }
    );
  }

  if (fileEntry.size <= 0) {
    return NextResponse.json(
      { error: 'Uploaded file cannot be empty' },
      { status: 400 }
    );
  }

  if (fileEntry.size > MAX_UPLOAD_SIZE_BYTES) {
    return NextResponse.json(
      { error: 'File exceeds maximum allowed size of 2MB' },
      { status: 413 }
    );
  }

  const buffer = Buffer.from(await fileEntry.arrayBuffer());
  if (buffer.byteLength === 0) {
    return NextResponse.json(
      { error: 'Uploaded file cannot be empty' },
      { status: 400 }
    );
  }
  if (buffer.byteLength > MAX_UPLOAD_SIZE_BYTES) {
    return NextResponse.json(
      { error: 'File exceeds maximum allowed size of 2MB' },
      { status: 413 }
    );
  }

  const validation = validateImageUploadBytes(fileEntry.type, buffer);
  if (!validation.ok) {
    return NextResponse.json({ error: validation.error }, { status: 400 });
  }

  const path = `contingents/${eventIdResult.data}/${crypto.randomUUID()}.${validation.detected.ext}`;
  const adminSupabase = createAdminSupabase();

  const { data: existingEvent, error: eventLookupError } = await adminSupabase
    .from('events')
    .select('id')
    .eq('id', eventIdResult.data)
    .maybeSingle();

  if (eventLookupError) {
    return mapPostgresError(eventLookupError);
  }
  if (!existingEvent) {
    return NextResponse.json({ error: 'Event not found' }, { status: 404 });
  }

  const { error: uploadError } = await adminSupabase.storage
    .from(CONTINGENT_PHOTOS_BUCKET)
    .upload(path, buffer, {
      contentType: validation.detected.mimeType,
      upsert: false,
    });

  if (uploadError) {
    return NextResponse.json(
      { error: uploadError.message || 'Failed to upload image to storage' },
      { status: 500 }
    );
  }

  const { data: publicUrlData } = adminSupabase.storage
    .from(CONTINGENT_PHOTOS_BUCKET)
    .getPublicUrl(path);

  return NextResponse.json(
    {
      path,
      publicUrl: publicUrlData.publicUrl,
    },
    { status: 201 }
  );
}
