import { useEffect, useEffectEvent, useState } from 'react';
import { Animated, Easing, type LayoutChangeEvent, useWindowDimensions } from 'react-native';

export function useSheetAnimation(visible: boolean, onHidden?: () => void) {
  const [progress] = useState(() => new Animated.Value(0));
  const [sheetHeight, setSheetHeight] = useState(0);
  const { height: windowHeight } = useWindowDimensions();
  const hidden = useEffectEvent(() => onHidden?.());

  useEffect(() => {
    if (!sheetHeight) return;
    const animation = Animated.timing(progress, {
      toValue: visible ? 1 : 0,
      duration: visible ? 320 : 220,
      easing: visible ? Easing.out(Easing.cubic) : Easing.in(Easing.cubic),
      useNativeDriver: true,
    });
    animation.start(({ finished }) => {
      if (finished && !visible) hidden();
    });
    return () => animation.stop();
  }, [visible, sheetHeight, progress]);

  function onLayout(event: LayoutChangeEvent) {
    if (!sheetHeight) setSheetHeight(event.nativeEvent.layout.height);
  }

  return {
    onLayout,
    backdropStyle: { opacity: progress },
    sheetStyle: {
      transform: [{ translateY: progress.interpolate({ inputRange: [0, 1], outputRange: [sheetHeight || windowHeight, 0] }) }],
    },
  };
}
