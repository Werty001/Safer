'use client';

import { Box, Button, Text } from '@chakra-ui/react';
import { useTranslations } from 'next-intl';
import { useRef, useState } from 'react';
import type { StrokeData, StrokePoint } from '@/lib/signatures';

const MIN_POINTS = 20;
export type SignaturePadResult = { stroke_data: StrokeData; image_png_base64: string };

/**
 * Where a person signs with a finger, a pen or the mouse. It shows what is being signed (the statement and a summary),
 * records every point with its time, and hands back the strokes plus a PNG. The server checks the stroke and stores the
 * hash of the signed record; the pad never decides validity.
 */
export default function SignaturePad({ statement, summary, busy, onSign }: { statement: string; summary?: string; busy?: boolean; onSign: (result: SignaturePadResult) => void }) {
  const t = useTranslations('signature');
  const canvas = useRef<HTMLCanvasElement>(null);
  const strokes = useRef<StrokePoint[][]>([]);
  const origin = useRef(0);
  const drawing = useRef(false);
  const [points, setPoints] = useState(0);

  const at = (e: React.PointerEvent<HTMLCanvasElement>): StrokePoint => {
    const rect = e.currentTarget.getBoundingClientRect();
    return { x: Math.round(((e.clientX - rect.left) / rect.width) * e.currentTarget.width), y: Math.round(((e.clientY - rect.top) / rect.height) * e.currentTarget.height), t: Math.round(performance.now() - origin.current) };
  };

  function start(e: React.PointerEvent<HTMLCanvasElement>) {
    e.currentTarget.setPointerCapture(e.pointerId);
    if (strokes.current.length === 0) origin.current = performance.now();
    drawing.current = true;
    strokes.current.push([at(e)]);
  }

  function move(e: React.PointerEvent<HTMLCanvasElement>) {
    if (!drawing.current) return;
    const stroke = strokes.current[strokes.current.length - 1];
    const prev = stroke[stroke.length - 1];
    const p = at(e);
    stroke.push(p);
    const ctx = e.currentTarget.getContext('2d');
    if (ctx) {
      ctx.lineWidth = 2.5;
      ctx.lineCap = 'round';
      ctx.strokeStyle = '#111111';
      ctx.beginPath();
      ctx.moveTo(prev.x, prev.y);
      ctx.lineTo(p.x, p.y);
      ctx.stroke();
    }
    setPoints(strokes.current.reduce((n, s) => n + s.length, 0));
  }

  const end = () => {
    drawing.current = false;
  };

  function clear() {
    strokes.current = [];
    setPoints(0);
    const c = canvas.current;
    c?.getContext('2d')?.clearRect(0, 0, c.width, c.height);
  }

  function confirm() {
    const c = canvas.current;
    if (!c) return;
    onSign({ stroke_data: { width: c.width, height: c.height, strokes: strokes.current }, image_png_base64: c.toDataURL('image/png').split(',')[1] });
  }

  return (
    <Box>
      <Text fontWeight="medium" mb="1">
        {statement}
      </Text>
      {summary && (
        <Text textStyle="sm" color="fg.muted" mb="2">
          {summary}
        </Text>
      )}
      <canvas
        ref={canvas}
        width={600}
        height={200}
        aria-label={t('area')}
        onPointerDown={start}
        onPointerMove={move}
        onPointerUp={end}
        onPointerCancel={end}
        style={{ width: '100%', maxWidth: 600, height: 'auto', aspectRatio: '3 / 1', background: '#fff', border: '1px solid #999', borderRadius: 6, touchAction: 'none' }}
      />
      {points > 0 && points < MIN_POINTS && (
        <Text role="status" textStyle="sm" color="fg.warning">
          {t('tooShort')}
        </Text>
      )}
      <Box mt="2">
        <Button size="sm" loading={busy} disabled={points < MIN_POINTS} onClick={confirm}>
          {t('sign')}
        </Button>
        <Button size="sm" variant="outline" ms="2" onClick={clear}>
          {t('clear')}
        </Button>
      </Box>
    </Box>
  );
}
