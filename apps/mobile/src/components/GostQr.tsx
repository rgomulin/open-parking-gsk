import { useMemo } from 'react';
import type { ComponentType } from 'react';
import { StyleSheet, View } from 'react-native';
import QRCode from 'qrcode';
import SvgBase, { Rect as RectBase } from 'react-native-svg';

// В pnpm-воркспейсе react-native-svg может видеть другую копию @types/react —
// приводим к общему типу компонента, чтобы JSX не падал на проверке типов.
const Svg = SvgBase as unknown as ComponentType<Record<string, unknown>>;
const Rect = RectBase as unknown as ComponentType<Record<string, unknown>>;

/** ГОСТ-QR рисуем из той же строки, что и веб-кабинет (формат ГОСТ Р 56042-2014). */
export function GostQr({ value, size = 200 }: { value: string; size?: number }) {
  const matrix = useMemo(() => {
    try {
      const qr = QRCode.create(value, { errorCorrectionLevel: 'M' });
      return { count: qr.modules.size, data: qr.modules.data };
    } catch {
      return null;
    }
  }, [value]);

  if (!matrix) return null;
  const cell = size / matrix.count;

  return (
    <View style={[styles.box, { width: size, height: size }]}>
      <Svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
        <Rect x={0} y={0} width={size} height={size} fill="#fff" />
        {Array.from({ length: matrix.count }, (_, row) =>
          Array.from({ length: matrix.count }, (_, col) =>
            matrix.data[row * matrix.count + col] ? (
              <Rect
                key={`${row}-${col}`}
                x={col * cell}
                y={row * cell}
                width={cell + 0.5}
                height={cell + 0.5}
                fill="#0F172A"
              />
            ) : null,
          ),
        )}
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { borderWidth: 1, borderColor: '#E2E8F0', borderRadius: 8, overflow: 'hidden' },
});
