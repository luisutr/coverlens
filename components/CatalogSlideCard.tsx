import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import React from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';
import { theme } from '../constants/theme';
import { GameRecord } from '../database/dbConfig';
import HeartBurstOverlay from './HeartBurstOverlay';
import { getIgdbImageRequestHeadersSync } from '../services/igdbImageRequest';
import { pickGridCoverDisplayUri } from '../services/storage/coverThumbUrls';
import { formatMoneyMinor } from '../services/utils/moneyFormat';

/** Altura por defecto del área de portada: evita saltos al cambiar de slot en el carrusel. */
export const SLIDE_COVER_HEIGHT = 280;

type Props = {
  game: GameRecord;
  indexLabel?: string;
  igdbClientId?: string | null;
  heartTrigger?: number;
  heartBurstFavorited?: boolean;
  /** Solo la ficha activa muestra favorito / corazón. */
  showInteractive?: boolean;
  coverHeight?: number;
  compact?: boolean;
};

function CatalogSlideCardInner({
  game,
  indexLabel,
  igdbClientId,
  heartTrigger = 0,
  heartBurstFavorited = false,
  showInteractive = false,
  coverHeight = SLIDE_COVER_HEIGHT,
  compact = false,
}: Props) {
  const coverUrl = pickGridCoverDisplayUri(game.coverUrl, game.coverLocalThumbUri);
  const coverHeaders = getIgdbImageRequestHeadersSync(coverUrl, igdbClientId ?? undefined);
  const coverSource =
    coverUrl != null && coverUrl !== ''
      ? coverHeaders
        ? { uri: coverUrl, headers: coverHeaders }
        : { uri: coverUrl }
      : null;

  const valorLabel = formatMoneyMinor(game.valueCents ?? null, game.valueCurrency ?? null);

  return (
    <View style={[styles.card, compact && styles.cardCompact, showInteractive && styles.cardActive]}>
      <View style={[styles.coverWrap, { height: coverHeight, marginBottom: compact ? 8 : 12 }]}>
        {coverSource ? (
          <Image
            source={coverSource}
            style={styles.cover}
            contentFit="contain"
            transition={0}
            recyclingKey={`slide-${game.id}`}
            cachePolicy="memory-disk"
          />
        ) : (
          <View style={styles.coverPlaceholder}>
            <Ionicons name="game-controller-outline" size={48} color="#333" />
            <Text style={styles.coverPlaceholderText}>SIN CARÁTULA</Text>
          </View>
        )}
        {showInteractive ? (
          <>
            <HeartBurstOverlay trigger={heartTrigger} favorited={heartBurstFavorited} />
            <View style={[styles.playedBadge, game.played === 1 && styles.playedBadgeOn]}>
              <Ionicons
                name={game.played === 1 ? 'checkmark-circle' : 'time-outline'}
                size={14}
                color={game.played === 1 ? '#2ecc71' : theme.colors.textDim}
              />
              <Text style={[styles.playedBadgeText, game.played === 1 && styles.playedBadgeTextOn]}>
                {game.played === 1 ? 'Jugado' : 'Sin jugar'}
              </Text>
            </View>
            {(game.discOnly === 1 || game.favorite === 1) ? (
              <View style={styles.topRightBadges}>
                {game.discOnly === 1 ? (
                  <View style={styles.favBadge}>
                    <Ionicons name="disc" size={16} color={theme.colors.primary} />
                  </View>
                ) : null}
                {game.favorite === 1 ? (
                  <View style={styles.favBadge}>
                    <Ionicons name="heart" size={16} color="#ff4268" />
                  </View>
                ) : null}
              </View>
            ) : null}
          </>
        ) : null}
      </View>

      <Text style={[styles.title, compact && styles.titleCompact]} numberOfLines={2}>
        {game.title}
      </Text>
      <Text style={styles.platform} numberOfLines={1}>
        {game.platform}
      </Text>
      {valorLabel ? (
        <Text style={styles.value} numberOfLines={1}>
          est. {valorLabel}
        </Text>
      ) : (
        <View style={styles.valueSpacer} />
      )}
      {indexLabel ? (
        <Text style={[styles.indexLabel, compact && { marginTop: 4 }]}>{indexLabel}</Text>
      ) : null}
      {!compact &&
        (showInteractive ? (
          <Text style={styles.hint}>Doble toque: favorito · Toque: abrir ficha</Text>
        ) : (
          <View style={styles.hintSpacer} />
        ))}
    </View>
  );
}

const CatalogSlideCard = React.memo(CatalogSlideCardInner);
export default CatalogSlideCard;

const styles = StyleSheet.create({
  card: {
    height: '100%',
    backgroundColor: '#111111',
    borderRadius: 18,
    borderWidth: 1,
    borderColor: '#1e1e1e',
    padding: 14,
    overflow: 'hidden',
  },
  cardCompact: {
    padding: 11,
  },
  cardActive: {
    borderColor: 'rgba(0, 127, 255, 0.35)',
    ...Platform.select({
      ios: {
        shadowColor: '#007fff',
        shadowOffset: { width: 0, height: 8 },
        shadowOpacity: 0.28,
        shadowRadius: 16,
      },
      android: {
        elevation: 10,
      },
    }),
  },
  coverWrap: {
    height: SLIDE_COVER_HEIGHT,
    borderRadius: 12,
    backgroundColor: '#1a1a1a',
    overflow: 'hidden',
    marginBottom: 12,
  },
  cover: {
    width: '100%',
    height: '100%',
  },
  coverPlaceholder: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  coverPlaceholderText: {
    color: '#333',
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1,
  },
  topRightBadges: {
    position: 'absolute',
    top: 10,
    right: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  favBadge: {
    backgroundColor: 'rgba(0,0,0,0.55)',
    borderRadius: 14,
    padding: 6,
  },
  playedBadge: {
    position: 'absolute',
    top: 10,
    left: 10,
    backgroundColor: 'rgba(0,0,0,0.68)',
    borderRadius: 14,
    paddingHorizontal: 8,
    paddingVertical: 5,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.12)',
  },
  playedBadgeOn: {
    borderColor: 'rgba(46,204,113,0.45)',
  },
  playedBadgeText: {
    color: theme.colors.textDim,
    fontSize: 11,
    fontWeight: '700',
  },
  playedBadgeTextOn: {
    color: '#2ecc71',
  },
  title: {
    color: theme.colors.textLight,
    fontSize: 18,
    fontWeight: '800',
    lineHeight: 24,
    minHeight: 48,
  },
  titleCompact: {
    fontSize: 16,
    lineHeight: 21,
    minHeight: 42,
  },
  platform: {
    color: theme.colors.primary,
    fontSize: 14,
    fontWeight: '700',
    marginTop: 4,
    minHeight: 20,
  },
  value: {
    color: '#9acd32',
    fontSize: 13,
    fontWeight: '700',
    marginTop: 4,
    minHeight: 18,
  },
  valueSpacer: {
    minHeight: 18,
    marginTop: 4,
  },
  indexLabel: {
    color: theme.colors.textDim,
    fontSize: 12,
    marginTop: 10,
    textAlign: 'center',
    minHeight: 16,
  },
  hint: {
    color: theme.colors.textDim,
    fontSize: 11,
    marginTop: 4,
    textAlign: 'center',
    fontStyle: 'italic',
    minHeight: 16,
  },
  hintSpacer: {
    minHeight: 16,
    marginTop: 4,
  },
});
