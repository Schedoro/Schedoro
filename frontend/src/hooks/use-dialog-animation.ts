import { useEffect, useEffectEvent, useState } from 'react';
import { Animated, Easing } from 'react-native';

export function useDialogAnimation(visible: boolean, onHidden?: () => void) {
  const [progress] = useState(() => new Animated.Value(0));
  const [mounted, setMounted] = useState(visible);
  const hidden = useEffectEvent(() => onHidden?.());

  if (visible && !mounted) setMounted(true);

  useEffect(() => {
    const animation = Animated.timing(progress, {
      toValue: visible ? 1 : 0,
      duration: visible ? 220 : 160,
      easing: visible ? Easing.out(Easing.cubic) : Easing.in(Easing.cubic),
      useNativeDriver: true,
    });
    animation.start(({ finished }) => {
      if (finished && !visible) {
        setMounted(false);
        hidden();
      }
    });
    return () => animation.stop();
  }, [visible, progress]);

  return {
    mounted,
    backdropStyle: { opacity: progress },
    dialogStyle: {
      opacity: progress,
      transform: [{ scale: progress.interpolate({ inputRange: [0, 1], outputRange: [0.95, 1] }) }],
    },
  };
}
