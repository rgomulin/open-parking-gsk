import { useState } from 'react';
import * as ImagePicker from 'expo-image-picker';
import { View } from 'react-native';
import { Button, Muted } from './ui';

export interface PickedPhoto {
  uri: string;
  name: string;
  type: string;
}

/** Выбор одного фото/скана. Для нескольких фото компонент вызывается повторно. */
export function PhotoPicker({
  onPick,
  label = 'Прикрепить фото',
}: {
  onPick: (photo: PickedPhoto) => void;
  label?: string;
}) {
  const [error, setError] = useState<string | null>(null);

  const pick = async (useCamera: boolean) => {
    setError(null);
    try {
      const result = useCamera
        ? await ImagePicker.launchCameraAsync({ quality: 0.7 })
        : await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.7 });
      if (result.canceled || !result.assets[0]) return;
      const asset = result.assets[0];
      const name = asset.fileName ?? `photo-${Date.now()}.jpg`;
      onPick({ uri: asset.uri, name, type: asset.mimeType ?? 'image/jpeg' });
    } catch {
      setError('Не удалось открыть галерею или камеру');
    }
  };

  return (
    <View>
      <Button title={label} variant="secondary" onPress={() => void pick(false)} />
      <Button title="Сделать фото" variant="secondary" onPress={() => void pick(true)} />
      {error && <Muted>{error}</Muted>}
    </View>
  );
}
