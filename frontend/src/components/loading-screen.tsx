import { Image } from 'expo-image';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { Animated, Easing, StyleSheet, useWindowDimensions, View } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

const artwork = require('@/assets/images/logos/SchedoroLogoArtwork.svg');

// full screen purple loader, same as the "Loading Screen" frame in Figma
export default function LoadingScreen({ label = 'Loading' }: { label?: string }) {
  const { width, height } = useWindowDimensions();
  const [spin] = useState(() => new Animated.Value(0));

  useEffect(() => {
    const loop = Animated.loop(Animated.timing(spin, { toValue: 1, duration: 1000, easing: Easing.linear, useNativeDriver: true }));
    loop.start();
    return () => loop.stop();
  }, [spin]);

  // css-style 204.76deg gradient, worked out for the current screen size
  const angle = (204.76 * Math.PI) / 180;
  const dx = Math.sin(angle);
  const dy = -Math.cos(angle);
  const half = (Math.abs(width * dx) + Math.abs(height * dy)) / 2;

  return (
    <View style={styles.screen} accessibilityRole="progressbar" accessibilityLabel={label}>
      <StatusBar style="light" />
      <Svg width={width} height={height} style={StyleSheet.absoluteFill}>
        <Defs>
          <LinearGradient id="bg" gradientUnits="userSpaceOnUse" x1={width / 2 - dx * half} y1={height / 2 - dy * half} x2={width / 2 + dx * half} y2={height / 2 + dy * half}>
            <Stop offset="0" stopColor="#8585FD" />
            <Stop offset="0.73558" stopColor="#4646DC" />
          </LinearGradient>
        </Defs>
        <Rect width={width} height={height} fill="url(#bg)" />
      </Svg>
      <Image source={artwork} accessible={false} style={[styles.artwork, styles.artworkTop]} />
      <Image source={artwork} tintColor="#8383FC" accessible={false} style={[styles.artwork, styles.artworkBottom]} />
      <View style={styles.content}>
        <Image source={require('@/assets/images/logos/SchedoroLogoFullDark.svg')} accessible={false} style={styles.logo} />
        <Animated.View style={{ transform: [{ rotate: spin.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] }) }] }}>
          <Image source={require('@/assets/images/LoadingSpinner.svg')} accessible={false} style={styles.spinner} />
        </Animated.View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, overflow: 'hidden', backgroundColor: '#4646DC' },
  artwork: { position: 'absolute', left: '50%', width: 343, height: 474 },
  artworkTop: { top: -191, marginLeft: -178.5 },
  artworkBottom: { bottom: -273, marginLeft: -183.5 },
  content: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 20, paddingTop: 54 },
  logo: { width: 229, height: 51 },
  spinner: { width: 36, height: 36 },
});
