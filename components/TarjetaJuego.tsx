import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { theme } from '../constants/theme';
import { getIgdbImageRequestHeadersSync } from '../services/igdbImageRequest';

const STATUS_COLOR: Record<string, string> = {
  pending: '#aaaaaa',
  resolved: '#40d67b',
  partial: '#f1c40f',
  error: '#ff6b6b',
};

const STATUS_LABEL: Record<string, string> = {
  pending: 'Pendiente',
  resolved: 'Completa',
  partial: 'Parcial',
  error: 'Sin datos',
};

interface TarjetaJuegoProps {
  id: number;
  titulo: string;
  plataforma: string;
  coverUrl?: string | null;
  metadataStatus?: 'pending' | 'resolved' | 'partial' | 'error';
  favorito?: boolean;
  soloDisco?: boolean;
  jugado?: boolean;
  /** Texto ya formateado (ej. importe + moneda) */
  valorLabel?: string | null;
  /** Client ID de Twitch/IGDB (Ajustes): necesario para cargar imágenes del CDN de IGDB */
  igdbClientId?: string | null;
  /** Aumenta ligeramente las fuentes de la tarjeta para mejorar la legibilidad */
  largeText?: boolean;
  onOpen: (id: number) => void;
  onDelete: (id: number) => void;
}

export default function TarjetaJuego({
  id,
  titulo,
  plataforma,
  coverUrl,
  metadataStatus = 'pending',
  favorito = false,
  soloDisco = false,
  jugado = false,
  valorLabel = null,
  igdbClientId = null,
  largeText = false,
  onOpen,
  onDelete,
}: TarjetaJuegoProps) {
  const coverHeaders = getIgdbImageRequestHeadersSync(coverUrl, igdbClientId ?? undefined);
  const coverSource =
    coverUrl != null && coverUrl !== ''
      ? coverHeaders
        ? { uri: coverUrl, headers: coverHeaders }
        : { uri: coverUrl }
      : null;

  return (
    <View style={styles.wrapper}>
      <TouchableOpacity
        style={styles.card}
        activeOpacity={0.82}
        onPress={() => onOpen(id)}
        accessibilityRole="button"
        accessibilityLabel={`Abrir ${titulo}`}
        accessibilityHint="Abre la ficha detallada del juego"
      >

        {/* Portada */}
        <View style={styles.portadaContainer}>
          {coverSource ? (
            <Image
              source={coverSource}
              style={styles.coverImage}
              contentFit="contain"
              contentPosition="center"
              transition={200}
              cachePolicy="memory-disk"
              recyclingKey={`game-${id}-${coverUrl?.slice(-48) ?? 'x'}`}
            />
          ) : (
            <View style={styles.portadaPlaceholder}>
              <Ionicons name="game-controller-outline" size={32} color="#333" />
              <Text style={styles.portadaText}>SIN CARÁTULA</Text>
            </View>
          )}
        </View>

        {/* Metadata */}
        <Text style={[styles.titulo, largeText && styles.tituloLarge]} numberOfLines={2}>
          {titulo}
        </Text>
        <Text style={[styles.plataforma, largeText && styles.plataformaLarge]} numberOfLines={1}>
          {plataforma}
        </Text>
        {valorLabel ? (
          <Text
            style={[styles.valor, largeText && styles.valorLarge]}
            numberOfLines={1}
            accessibilityLabel={`Valor estimado ${valorLabel}`}
          >
            est. {valorLabel}
          </Text>
        ) : null}

        <View style={styles.footer}>
          <View style={styles.statusPill}>
            <View style={[styles.dot, { backgroundColor: STATUS_COLOR[metadataStatus] ?? '#aaa' }]} />
            <Text style={[styles.statusText, largeText && styles.statusTextLarge]} numberOfLines={1}>
              {STATUS_LABEL[metadataStatus] ?? metadataStatus}
            </Text>
          </View>
          <View style={styles.badges}>
            <Ionicons
              name={jugado ? 'checkmark-circle' : 'checkmark-circle-outline'}
              size={14}
              color={jugado ? '#2ecc71' : theme.colors.textDim}
            />
            <Ionicons
              name={favorito ? 'heart' : 'heart-outline'}
              size={14}
              color={favorito ? '#ff4268' : theme.colors.textDim}
            />
            <Ionicons
              name={soloDisco ? 'disc' : 'disc-outline'}
              size={14}
              color={soloDisco ? theme.colors.primary : theme.colors.textDim}
            />
          </View>
        </View>

      </TouchableOpacity>

      {/* Botón eliminar: hermano absoluto para evitar conflictos de gestos */}
      <TouchableOpacity
        style={styles.deleteBtn}
        onPress={() => onDelete(id)}
        hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
        accessibilityRole="button"
        accessibilityLabel={`Eliminar ${titulo}`}
        accessibilityHint="Quita este juego de la colección"
      >
        <Ionicons name="trash-outline" size={13} color="#ff6b6b" />
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    position: 'relative',
    width: '92%',
    maxWidth: 220,
    marginVertical: 8,
  },
  card: {
    width: '100%',
    backgroundColor: '#111111',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#2a2a2a',
    overflow: 'hidden',
  },
  /** ~proporción carátula PAL (ancho / alto); alto = ancho / ratio */
  portadaContainer: {
    width: '100%',
    aspectRatio: 90 / 128,
    backgroundColor: '#1a1a1a',
  },
  coverImage: {
    width: '100%',
    height: '100%',
  },
  portadaPlaceholder: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  portadaText: {
    color: '#333333',
    fontSize: 10.5,
    fontWeight: '700',
    letterSpacing: 1,
  },
  titulo: {
    color: theme.colors.textLight,
    fontSize: 13.5,
    fontWeight: '700',
    marginTop: 7,
    marginHorizontal: 8,
    lineHeight: 18,
  },
  tituloLarge: {
    fontSize: 15,
    lineHeight: 20,
  },
  plataforma: {
    color: '#4da6ff',
    fontSize: 11.5,
    fontWeight: '600',
    marginHorizontal: 8,
    marginTop: 2,
    marginBottom: 2,
  },
  plataformaLarge: {
    fontSize: 13,
  },
  valor: {
    color: '#9acd32',
    fontSize: 11.5,
    fontWeight: '700',
    marginHorizontal: 8,
    marginBottom: 5,
  },
  valorLarge: {
    fontSize: 13,
  },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    paddingBottom: 8,
    gap: 6,
  },
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    flex: 1,
    minWidth: 0,
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  statusText: {
    color: theme.colors.textDim,
    fontSize: 9.5,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    flexShrink: 1,
  },
  statusTextLarge: {
    fontSize: 10.5,
  },
  badges: {
    flexDirection: 'row',
    gap: 5,
    alignItems: 'center',
  },
  deleteBtn: {
    position: 'absolute',
    top: 6,
    right: 6,
    backgroundColor: 'rgba(0,0,0,0.65)',
    borderRadius: 12,
    width: 24,
    height: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
