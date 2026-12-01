import React, { useEffect, useRef } from 'react';
import { Platform } from 'react-native';
import RNDateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker';

type Props = React.ComponentProps<typeof RNDateTimePicker>;

/**
 * Drop-in replacement for <DateTimePicker>.
 *
 * On Android the component version re-creates the native calendar dialog whenever the screen
 * re-renders (location updates, form state, an RN <Modal> around it). The dialog then closes by
 * itself and can crash the app. Here Android opens the dialog once, imperatively, when this
 * component mounts, and reports the result through the same onChange(event, date) callback.
 * A cancelled dialog passes no date, so screens that check `if (date)` keep the old value.
 * iOS and web keep the normal component.
 */
export default function SafeDateTimePicker(props: Props) {
  const latest = useRef(props);
  latest.current = props;

  useEffect(() => {
    if (Platform.OS !== 'android') return undefined;
    const p = latest.current as any;
    const mode = p.mode === 'time' ? 'time' : 'date';
    let finished = false;
    DateTimePickerAndroid.open({
      value: p.value instanceof Date && !Number.isNaN(p.value.getTime()) ? p.value : new Date(),
      mode,
      display: p.display === 'spinner' ? 'spinner' : 'default',
      is24Hour: p.is24Hour,
      minimumDate: p.minimumDate,
      maximumDate: p.maximumDate,
      onChange: (event: any, date?: Date) => {
        finished = true;
        const cb = (latest.current as any).onChange;
        if (typeof cb === 'function') cb(event, event?.type === 'set' ? date : undefined);
      },
    });
    return () => {
      if (!finished) {
        try {
          DateTimePickerAndroid.dismiss(mode);
        } catch {
          /* already closed */
        }
      }
    };
  }, []);

  if (Platform.OS === 'android') return null;
  return <RNDateTimePicker {...(props as any)} />;
}
