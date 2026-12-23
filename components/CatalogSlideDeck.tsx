import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  Extrapolation,
  interpolate,
  runOnJS,
  SharedValue,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { theme } from '../constants/theme';
import { GameRecord } from '../database/dbConfig';
import CatalogSlideCard from './CatalogSlideCard';

const SWIPE_VELOCITY = 420;

function useDeckDimensions() {
  const { width: SCREEN_W, height: SCREEN_H } = useWindowDimensions();
  const isTablet = SCREEN_W >= 768;
  const CARD_W = isTablet ? Math.min(460, Math.round(SCREEN_W * 0.52)) : Math.round(SCREEN_W * 0.8);
  const CARD_GAP = 14;
  const STRIDE = CARD_W + CARD_GAP;
  const SWIPE_THRESHOLD = STRIDE * 0.2;
  return { SCREEN_W, SCREEN_H, isTablet, CARD_W, STRIDE, SWIPE_THRESHOLD };
}
const TAP_MAX_DISTANCE = 10;
const PAN_ACTIVE_OFFSET = 10;
const OPEN_SUPPRESS_MS = 450;

type Props = {
  games: GameRecord[];
  currentIndex: number;
  onIndexChange: (index: number) => void;
  onOpen: (gameId: number) => void;
  onToggleFavorite: (gameId: number) => void;
  onToggleDiscOnly: (gameId: number) => void;
  onTogglePlayed: (gameId: number) => void;
  igdbClientId?: string | null;
  emptyComponent: React.ReactNode;
};

type CarouselSlotProps = {
  gameIndex: number;
  game: GameRecord;
  activeIndexSv: SharedValue<number>;
  translateX: SharedValue<number>;
  cardHeight: number;
  coverHeight: number;
  cardTop: number;
  compact: boolean;
  indexLabel?: string;
  igdbClientId?: string | null;
  heartTrigger?: number;
  heartBurstFavorited?: boolean;
  showInteractive?: boolean;
};

function CarouselSlot({
  gameIndex,
  game,
  activeIndexSv,
  translateX,
  cardHeight,
  coverHeight,
  cardTop,
  compact,
  indexLabel,
  igdbClientId,
  heartTrigger,
  heartBurstFavorited,
  showInteractive = false,
}: CarouselSlotProps) {
  const { SCREEN_W, CARD_W, STRIDE } = useDeckDimensions();

  const slotStyle = useAnimatedStyle(() => {
    const relIndex = gameIndex - activeIndexSv.value;
    const offsetX = relIndex * STRIDE + translateX.value;
    const centerDist = Math.abs(offsetX) / STRIDE;
    const scale = interpolate(centerDist, [0, 1], [1, 0.86], Extrapolation.CLAMP);
    const opacity = interpolate(centerDist, [0, 0.45, 1], [1, 0.62, 0.34], Extrapolation.CLAMP);

    return {
      position: 'absolute',
      width: CARD_W,
      height: cardHeight,
      top: cardTop,
      left: (SCREEN_W - CARD_W) / 2,
      transform: [{ translateX: offsetX }, { scale }],
      opacity,
      zIndex: Math.round(100 - centerDist * 90),
    };
  });

  const veilStyle = useAnimatedStyle(() => {
    const relIndex = gameIndex - activeIndexSv.value;
    const offsetX = relIndex * STRIDE + translateX.value;
    const centerDist = Math.abs(offsetX) / STRIDE;
    return {
      opacity: interpolate(centerDist, [0, 0.35, 1], [0, 0.25, 0.45], Extrapolation.CLAMP),
    };
  });

  return (
    <Animated.View style={slotStyle} pointerEvents={showInteractive ? 'auto' : 'none'}>
      <CatalogSlideCard
        game={game}
        indexLabel={indexLabel}
        igdbClientId={igdbClientId}
        heartTrigger={heartTrigger}
        heartBurstFavorited={heartBurstFavorited}
        showInteractive={showInteractive}
        coverHeight={coverHeight}
        compact={compact}
      />
      <Animated.View style={[styles.sideVeil, veilStyle]} pointerEvents="none" />
    </Animated.View>
  );
}

export default function CatalogSlideDeck({
  games,
  currentIndex,
  onIndexChange,
  onOpen,
  onToggleFavorite,
  onToggleDiscOnly,
  onTogglePlayed,
  igdbClientId,
  emptyComponent,
}: Props) {
  const { SCREEN_H, isTablet, STRIDE, SWIPE_THRESHOLD } = useDeckDimensions();
  const [stageH, setStageH] = React.useState(0);
  const [heartTrigger, setHeartTrigger] = React.useState(0);
  const [heartBurstFavorited, setHeartBurstFavorited] = React.useState(false);
  const [deckIndex, setDeckIndex] = React.useState(currentIndex);
  const translateX = useSharedValue(0);
  const activeIndexSv = useSharedValue(currentIndex);
  const countSv = useSharedValue(games.length);
  const panDidMoveSv = useSharedValue(false);
  const suppressOpenRef = React.useRef(false);
  const suppressTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);

  const fallbackStageH = Math.max(240, SCREEN_H - 340);
  const effectiveStageH = stageH > 0 ? stageH : fallbackStageH;
  const maxCardH = isTablet ? 640 : 490;
  const cardHeight = Math.max(230, Math.min(effectiveStageH - 6, maxCardH));
  const compact = cardHeight < 370;
  const textReserve = compact ? 142 : 184;
  const coverHeight = Math.max(116, cardHeight - textReserve);
  const cardTop = Math.max(0, Math.round((effectiveStageH - cardHeight) / 2));

  const suppressOpenBriefly = React.useCallback(() => {
    suppressOpenRef.current = true;
    if (suppressTimerRef.current) clearTimeout(suppressTimerRef.current);
    suppressTimerRef.current = setTimeout(() => {
      suppressOpenRef.current = false;
      suppressTimerRef.current = null;
    }, OPEN_SUPPRESS_MS);
  }, []);

  React.useEffect(
    () => () => {
      if (suppressTimerRef.current) clearTimeout(suppressTimerRef.current);
    },
    []
  );

  React.useEffect(() => {
    setDeckIndex(currentIndex);
    activeIndexSv.value = currentIndex;
    countSv.value = games.length;
    translateX.value = 0;
  }, [activeIndexSv, countSv, currentIndex, games.length, translateX]);

  const game = games[deckIndex] ?? null;
  const prevGame = deckIndex > 0 ? games[deckIndex - 1] : null;
  const nextGame = deckIndex < games.length - 1 ? games[deckIndex + 1] : null;

  const applyIndexChange = React.useCallback(
    (nextIndex: number) => {
      setDeckIndex(nextIndex);
      activeIndexSv.value = nextIndex;
      translateX.value = 0;
      onIndexChange(nextIndex);
    },
    [activeIndexSv, onIndexChange, translateX]
  );

  const bounceBack = React.useCallback(() => {
    translateX.value = withSpring(0, { damping: 20, stiffness: 240 });
  }, [translateX]);

  const commitSwipe = React.useCallback(
    (direction: 'left' | 'right') => {
      suppressOpenBriefly();
      const target = direction === 'left' ? -STRIDE : STRIDE;
      translateX.value = withTiming(target, { duration: 240 }, (finished) => {
        if (!finished) return;
        const count = countSv.value;
        const idx = activeIndexSv.value;
        const nextIdx = direction === 'left' ? idx + 1 : idx - 1;
        if (nextIdx < 0 || nextIdx >= count) {
          translateX.value = withSpring(0, { damping: 20, stiffness: 240 });
          return;
        }
        runOnJS(applyIndexChange)(nextIdx);
      });
    },
    [activeIndexSv, applyIndexChange, countSv, STRIDE, suppressOpenBriefly, translateX]
  );

  const panGesture = React.useMemo(
    () =>
      Gesture.Pan()
        .activeOffsetX([-PAN_ACTIVE_OFFSET, PAN_ACTIVE_OFFSET])
        .failOffsetY([-28, 28])
        .onBegin(() => {
          'worklet';
          panDidMoveSv.value = false;
        })
        .onUpdate((e) => {
          'worklet';
          if (Math.abs(e.translationX) > PAN_ACTIVE_OFFSET) {
            panDidMoveSv.value = true;
          }
          const idx = activeIndexSv.value;
          const count = countSv.value;
          if (e.translationX > 0 && idx === 0) {
            translateX.value = e.translationX * 0.28;
            return;
          }
          if (e.translationX < 0 && idx >= count - 1) {
            translateX.value = e.translationX * 0.28;
            return;
          }
          translateX.value = e.translationX;
        })
        .onEnd((e) => {
          'worklet';
          const idx = activeIndexSv.value;
          const count = countSv.value;
          const tx = e.translationX;
          const vx = e.velocityX;
          const moved =
            panDidMoveSv.value ||
            Math.abs(tx) > TAP_MAX_DISTANCE ||
            Math.abs(vx) > SWIPE_VELOCITY * 0.5;
          if (moved) {
            runOnJS(suppressOpenBriefly)();
          }
          if (tx <= -SWIPE_THRESHOLD || vx <= -SWIPE_VELOCITY) {
            if (idx < count - 1) {
              runOnJS(commitSwipe)('left');
              return;
            }
            runOnJS(bounceBack)();
            return;
          }
          if (tx >= SWIPE_THRESHOLD || vx >= SWIPE_VELOCITY) {
            if (idx > 0) {
              runOnJS(commitSwipe)('right');
              return;
            }
            runOnJS(bounceBack)();
            return;
          }
          runOnJS(bounceBack)();
        }),
    [
      activeIndexSv,
      bounceBack,
      commitSwipe,
      countSv,
      panDidMoveSv,
      suppressOpenBriefly,
      SWIPE_THRESHOLD,
      translateX,
    ]
  );

  const handleToggleFavorite = React.useCallback(() => {
    if (!game) return;
    const nextFav = game.favorite !== 1;
    setHeartBurstFavorited(nextFav);
    setHeartTrigger((n) => n + 1);
    onToggleFavorite(game.id);
  }, [game, onToggleFavorite]);

  const handleOpen = React.useCallback(() => {
    if (!game || suppressOpenRef.current) return;
    onOpen(game.id);
  }, [game, onOpen]);

  const tapGesture = React.useMemo(() => {
    const doubleTap = Gesture.Tap()
      .numberOfTaps(2)
      .maxDelay(300)
      .maxDistance(TAP_MAX_DISTANCE)
      .requireExternalGestureToFail(panGesture)
      .onEnd(() => {
        runOnJS(handleToggleFavorite)();
      });

    const singleTap = Gesture.Tap()
      .numberOfTaps(1)
      .maxDuration(250)
      .maxDistance(TAP_MAX_DISTANCE)
      .requireExternalGestureToFail(panGesture)
      .requireExternalGestureToFail(doubleTap)
      .onEnd(() => {
        runOnJS(handleOpen)();
      });

    return Gesture.Exclusive(doubleTap, singleTap);
  }, [handleOpen, handleToggleFavorite, panGesture]);

  const composed = React.useMemo(
    () => Gesture.Exclusive(panGesture, tapGesture),
    [panGesture, tapGesture]
  );

  if (games.length === 0) {
    return <View style={styles.emptyWrap}>{emptyComponent}</View>;
  }

  if (!game) {
    return <View style={styles.emptyWrap}>{emptyComponent}</View>;
  }

  const indexLabel = `${deckIndex + 1} / ${games.length}`;

  return (
    <View style={styles.deck}>
      <GestureDetector gesture={composed}>
        <View
          style={styles.carouselStage}
          onLayout={(e) => setStageH(e.nativeEvent.layout.height)}
          accessible
          accessibilityRole="adjustable"
          accessibilityLabel={`Juego ${deckIndex + 1} de ${games.length}: ${game.title}, ${game.platform}`}
          accessibilityHint="Desliza izquierda para el siguiente juego, desliza derecha para el anterior, toca dos veces para favorito, toca una vez para abrir la ficha"
          accessibilityValue={{ min: 1, max: games.length, now: deckIndex + 1 }}
        >
          {prevGame ? (
            <CarouselSlot
              key={prevGame.id}
              gameIndex={deckIndex - 1}
              game={prevGame}
              activeIndexSv={activeIndexSv}
              translateX={translateX}
              cardHeight={cardHeight}
              coverHeight={coverHeight}
              cardTop={cardTop}
              compact={compact}
              igdbClientId={igdbClientId}
            />
          ) : null}
          <CarouselSlot
            key={game.id}
            gameIndex={deckIndex}
            game={game}
            activeIndexSv={activeIndexSv}
            translateX={translateX}
            cardHeight={cardHeight}
            coverHeight={coverHeight}
            cardTop={cardTop}
            compact={compact}
            indexLabel={indexLabel}
            igdbClientId={igdbClientId}
            heartTrigger={heartTrigger}
            heartBurstFavorited={heartBurstFavorited}
            showInteractive
          />
          {nextGame ? (
            <CarouselSlot
              key={nextGame.id}
              gameIndex={deckIndex + 1}
              game={nextGame}
              activeIndexSv={activeIndexSv}
              translateX={translateX}
              cardHeight={cardHeight}
              coverHeight={coverHeight}
              cardTop={cardTop}
              compact={compact}
              igdbClientId={igdbClientId}
            />
          ) : null}
        </View>
      </GestureDetector>
      <View style={styles.quickActionsRow}>
        <Pressable
          style={[styles.quickBtn, game.played === 1 && styles.quickBtnPlayed]}
          onPress={() => onTogglePlayed(game.id)}
          accessibilityRole="togglebutton"
          accessibilityLabel={game.played === 1 ? 'Marcar como sin jugar' : 'Marcar como jugado'}
          accessibilityState={{ checked: game.played === 1 }}
        >
          <Ionicons
            name={game.played === 1 ? 'checkmark-circle' : 'checkmark-circle-outline'}
            size={18}
            color={game.played === 1 ? '#2ecc71' : theme.colors.textDim}
          />
          <Text
            style={[styles.quickBtnText, game.played === 1 && styles.quickBtnTextPlayed]}
            numberOfLines={1}
          >
            {game.played === 1 ? 'Jugado' : 'Sin jugar'}
          </Text>
        </Pressable>

        <Pressable
          style={[styles.quickBtn, game.favorite === 1 && styles.quickBtnFav]}
          onPress={handleToggleFavorite}
          accessibilityRole="togglebutton"
          accessibilityLabel={game.favorite === 1 ? 'Quitar de favoritos' : 'Añadir a favoritos'}
          accessibilityState={{ checked: game.favorite === 1 }}
        >
          <Ionicons
            name={game.favorite === 1 ? 'heart' : 'heart-outline'}
            size={18}
            color={game.favorite === 1 ? '#ff4268' : theme.colors.textDim}
          />
          <Text
            style={[styles.quickBtnText, game.favorite === 1 && styles.quickBtnTextFav]}
            numberOfLines={1}
          >
            Favorito
          </Text>
        </Pressable>

        <Pressable
          style={[styles.quickBtn, game.discOnly === 1 && styles.quickBtnDisc]}
          onPress={() => onToggleDiscOnly(game.id)}
          accessibilityRole="togglebutton"
          accessibilityLabel={game.discOnly === 1 ? 'Desmarcar solo disco' : 'Marcar como solo disco'}
          accessibilityState={{ checked: game.discOnly === 1 }}
        >
          <Ionicons
            name={game.discOnly === 1 ? 'disc' : 'disc-outline'}
            size={18}
            color={game.discOnly === 1 ? theme.colors.primary : theme.colors.textDim}
          />
          <Text
            style={[styles.quickBtnText, game.discOnly === 1 && styles.quickBtnTextDisc]}
            numberOfLines={1}
          >
            Solo disco
          </Text>
        </Pressable>
      </View>
      <Text style={styles.swipeHint}>Desliza ← siguiente · → anterior</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  deck: {
    flex: 1,
    paddingBottom: 20,
  },
  carouselStage: {
    flex: 1,
    overflow: 'hidden',
  },
  sideVeil: {
    ...StyleSheet.absoluteFill,
    borderRadius: 18,
    backgroundColor: '#000',
  },
  emptyWrap: {
    flex: 1,
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  quickActionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 16,
    maxWidth: 520,
    width: '100%',
    alignSelf: 'center',
    marginTop: 6,
    marginBottom: 4,
  },
  quickBtn: {
    flex: 1,
    minHeight: 40,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingHorizontal: 8,
    paddingVertical: 7,
    borderRadius: 12,
    backgroundColor: '#111111',
    borderWidth: 1,
    borderColor: '#2a2a2a',
  },
  quickBtnPlayed: {
    borderColor: '#2ecc71',
    backgroundColor: 'rgba(46,204,113,0.14)',
  },
  quickBtnFav: {
    borderColor: '#ff4268',
    backgroundColor: 'rgba(255,66,104,0.14)',
  },
  quickBtnDisc: {
    borderColor: theme.colors.primary,
    backgroundColor: 'rgba(0,127,255,0.14)',
  },
  quickBtnText: {
    color: theme.colors.textDim,
    fontSize: 12,
    fontWeight: '600',
    flexShrink: 1,
  },
  quickBtnTextPlayed: {
    color: '#2ecc71',
  },
  quickBtnTextFav: {
    color: '#ff4268',
  },
  quickBtnTextDisc: {
    color: theme.colors.primary,
  },
  swipeHint: {
    color: theme.colors.textDim,
    fontSize: 11,
    textAlign: 'center',
    marginBottom: 8,
    fontStyle: 'italic',
  },
});
