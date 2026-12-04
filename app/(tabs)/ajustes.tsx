import { Ionicons } from '@expo/vector-icons';
import Constants from 'expo-constants';
import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system/legacy';
import { useFocusEffect, useRouter } from 'expo-router';
import React from 'react';
import {
  ActivityIndicator,
  Alert,
  Linking,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useFirstRunTour } from '../../contexts/FirstRunTourContext';
import {
  type CatalogViewMode,
  getCatalogViewMode,
  setCatalogViewMode,
} from '../../services/catalogViewMode';
import { getLargeTextMode, setLargeTextMode } from '../../services/largeTextMode';
import { theme } from '../../constants/theme';
import { VALUE_ESTIMATE_DISCLAIMER_FULL } from '../../constants/valueEstimateDisclaimer';
import { ATTRIBUTIONS, PRIVACY_POLICY_URL } from '../../constants/thirdPartyAttribution';
import {
  GameRecord,
  deleteAllGames,
  exportCatalogAsJson,
  getGames,
  importCatalogRows,
  initDatabase,
  removeDuplicatedBarcodes,
  updateGameMetadata,
  updateGameValueEstimate,
} from '../../database/dbConfig';
import { resolveValueEstimateFromPreferences } from '../../services/valuePreferenceResolver';
import {
  ApiCredentials,
  clearApiCredentials,
  getApiCredentials,
  providerLinks,
  saveApiCredentials,
} from '../../services/credentialsStore';
import {
  buildEbaySearchQueries,
  ebayUsesSandbox,
  fetchEbayApplicationToken,
} from '../../services/ebayPriceProvider';
import { resolvePreferredCoverUrl } from '../../services/coverPreferenceResolver';
import { withVpsCoverVersion } from '../../services/utils/vpsCoverVersion';
import {
  COVER_PROVIDER_LABELS,
  DEFAULT_COVER_SOURCE_PREFERENCES,
  loadCoverSourcePreferences,
  moveCoverProvider,
  saveCoverSourcePreferences,
  type CoverSourcePreferences,
} from '../../services/coverSourcePreferences';
import {
  DEFAULT_METADATA_SOURCE_PREFERENCES,
  METADATA_PROVIDER_LABELS,
  loadMetadataSourcePreferences,
  moveMetadataProvider,
  saveMetadataSourcePreferences,
  type MetadataSourcePreferences,
} from '../../services/metadataSourcePreferences';
import {
  DEFAULT_VALUE_SOURCE_PREFERENCES,
  VALUE_PROVIDER_LABELS,
  loadValueSourcePreferences,
  moveValueProvider,
  saveValueSourcePreferences,
  type ValueSourcePreferences,
} from '../../services/valueSourcePreferences';
import { deriveMetadataStatusFromGameFields } from '../../services/utils/metadataCompleteness';
import { resolveMetadata } from '../../services/metadataResolver';
import { parseCatalogImport } from '../../services/import/catalogImport';
import { invalidateIgdbImageCredentialsCache } from '../../services/igdbImageRequest';
import {
  enqueueCoverThumbCache,
  scheduleCoverThumbCache,
} from '../../services/storage/coverThumbCache';
import { fetchPriceChartingProduct } from '../../services/pricechartingProvider';
import { runCoverSourcesProbeLogLines } from '../../services/coverSourceProbe';
import { setOnboardingDone } from '../../services/onboardingState';

const IMPORT_HELP_INVALID_FILE =
  'CoverLens solo puede importar:\n\n' +
  '• Una copia de seguridad JSON creada con «Guardar copia de seguridad (JSON)».\n\n' +
  '• Un archivo CSV exportado desde Playnite con la extensión «Library Exporter Advanced» (con al menos las columnas «Nombre» y «Plataformas»).\n\n' +
  'No sirve el archivo .zip de respaldo de Playnite ni hojas de cálculo genéricas. Si importas desde Playnite, usa después «Completar fichas incompletas» en Mantenimiento.';

// ─── Componentes auxiliares ───────────────────────────────────────────────────

function SectionHeader({
  icon,
  title,
  subtitle,
  largeText = false,
}: {
  icon: string;
  title: string;
  subtitle?: string;
  largeText?: boolean;
}) {
  return (
    <View style={styles.sectionHeader}>
      <Ionicons name={icon as any} size={20} color={theme.colors.primary} style={{ marginTop: 1 }} />
      <View style={{ flex: 1 }}>
        <Text style={[styles.sectionTitle, largeText && { fontSize: 17 }]}>{title}</Text>
        {subtitle && (
          <Text style={[styles.sectionSubtitle, largeText && { fontSize: 14, lineHeight: 19 }]}>
            {subtitle}
          </Text>
        )}
      </View>
    </View>
  );
}

function ActionRow({
  icon,
  label,
  hint,
  onPress,
  loading,
  danger,
  largeText = false,
}: {
  icon: string;
  label: string;
  hint?: string;
  onPress: () => void;
  loading?: boolean;
  danger?: boolean;
  largeText?: boolean;
}) {
  return (
    <TouchableOpacity
      style={[styles.actionRow, danger && styles.actionRowDanger]}
      onPress={onPress}
      disabled={loading}
      activeOpacity={0.7}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={hint}
      accessibilityState={{ disabled: !!loading, busy: !!loading }}
    >
      <View style={styles.actionRowLeft}>
        <Ionicons
          name={icon as any}
          size={20}
          color={danger ? '#e74c3c' : theme.colors.primary}
          style={{ width: 24 }}
        />
        <View style={{ flex: 1 }}>
          <Text
            style={[
              styles.actionLabel,
              danger && styles.actionLabelDanger,
              largeText && { fontSize: 16 },
            ]}
          >
            {label}
          </Text>
          {hint && (
            <Text style={[styles.actionHint, largeText && { fontSize: 14, lineHeight: 19 }]}>
              {hint}
            </Text>
          )}
        </View>
      </View>
      {loading ? (
        <ActivityIndicator color={theme.colors.primary} size="small" />
      ) : (
        <Ionicons name="chevron-forward" size={18} color={danger ? '#e74c3c' : theme.colors.textDim} />
      )}
    </TouchableOpacity>
  );
}

// ─── Pantalla principal ───────────────────────────────────────────────────────

export default function AjustesScreen() {
  const router = useRouter();
  const { restartTour } = useFirstRunTour();
  
  const [portadasOpen, setPortadasOpen] = React.useState(false);
  const [metadatosOpen, setMetadatosOpen] = React.useState(false);
  const [valorOpen, setValorOpen] = React.useState(false);

  const [form, setForm] = React.useState<ApiCredentials>({
    screenScraperUsername: '',
    screenScraperPassword: '',
    screenScraperDevId: '',
    screenScraperDevPassword: '',
    steamGridDbApiKey: '',
    igdbClientId: '',
    igdbClientSecret: '',
    priceChartingToken: '',
    ebayClientId: '',
    ebayClientSecret: '',
    ebayMarketplaceId: 'EBAY_ES',
    gameUpcApiKey: '',
  });
  const [saving, setSaving] = React.useState(false);
  const [diagLog, setDiagLog] = React.useState<string[]>([]);
  const [diagRunning, setDiagRunning] = React.useState(false);
  const [coverProbeRunning, setCoverProbeRunning] = React.useState(false);
  const [devMode, setDevMode] = React.useState(false);
  const devTapCountRef = React.useRef(0);
  const devTapTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const onTitleTap = React.useCallback(() => {
    devTapCountRef.current += 1;
    if (devTapTimerRef.current) clearTimeout(devTapTimerRef.current);
    devTapTimerRef.current = setTimeout(() => {
      devTapCountRef.current = 0;
    }, 2000);
    if (devTapCountRef.current >= 7) {
      devTapCountRef.current = 0;
      setDevMode((prev) => {
        const next = !prev;
        Alert.alert(
          next ? '🛠 Modo desarrollador activado' : 'Modo desarrollador desactivado',
          next ? 'Se muestran las herramientas de diagnóstico.' : 'Herramientas de diagnóstico ocultas.'
        );
        return next;
      });
    }
  }, []);
  const [coverDlRunning, setCoverDlRunning] = React.useState(false);
  const [coverDlProgress, setCoverDlProgress] = React.useState('');
  const [retryRunning, setRetryRunning] = React.useState(false);
  const [retryProgress, setRetryProgress] = React.useState('');
  const [valueBatchRunning, setValueBatchRunning] = React.useState(false);
  const [valueBatchProgress, setValueBatchProgress] = React.useState('');
  const [importRunning, setImportRunning] = React.useState(false);
  const [importProgress, setImportProgress] = React.useState('');
  const [catalogGuideOpen, setCatalogGuideOpen] = React.useState(false);
  const [apisMetadataOpen, setApisMetadataOpen] = React.useState(false);
  const [largeText, setLargeText] = React.useState(false);
  const [viewMode, setViewMode] = React.useState<CatalogViewMode>('grid');
  const [gameCount, setGameCount] = React.useState(0);
  const [coverPrefs, setCoverPrefs] = React.useState<CoverSourcePreferences>(() => ({
    order: [...DEFAULT_COVER_SOURCE_PREFERENCES.order],
    enabled: { ...DEFAULT_COVER_SOURCE_PREFERENCES.enabled },
  }));
  const [valuePrefs, setValuePrefs] = React.useState<ValueSourcePreferences>(() => ({
    order: [...DEFAULT_VALUE_SOURCE_PREFERENCES.order],
    enabled: { ...DEFAULT_VALUE_SOURCE_PREFERENCES.enabled },
  }));
  const [metadataPrefs, setMetadataPrefs] = React.useState<MetadataSourcePreferences>(() => ({
    order: [...DEFAULT_METADATA_SOURCE_PREFERENCES.order],
    enabled: { ...DEFAULT_METADATA_SOURCE_PREFERENCES.enabled },
  }));

  const persistCoverPrefs = React.useCallback(async (next: CoverSourcePreferences) => {
    setCoverPrefs(next);
    await saveCoverSourcePreferences(next);
  }, []);

  const persistValuePrefs = React.useCallback(async (next: ValueSourcePreferences) => {
    setValuePrefs(next);
    await saveValueSourcePreferences(next);
  }, []);

  const persistMetadataPrefs = React.useCallback(async (next: MetadataSourcePreferences) => {
    setMetadataPrefs(next);
    await saveMetadataSourcePreferences(next);
  }, []);

  React.useEffect(() => {
    getApiCredentials().then(setForm).catch(() => {});
    initDatabase()
      .then(() => getGames())
      .then((gs) => setGameCount(gs.length))
      .catch(() => {});
    loadCoverSourcePreferences().then(setCoverPrefs).catch(() => {});
    loadMetadataSourcePreferences().then(setMetadataPrefs).catch(() => {});
    loadValueSourcePreferences().then(setValuePrefs).catch(() => {});
  }, []);

  useFocusEffect(
    React.useCallback(() => {
      getCatalogViewMode().then(setViewMode).catch(() => {});
      getLargeTextMode().then(setLargeText).catch(() => {});
      initDatabase()
        .then(() => getGames())
        .then((gs) => setGameCount(gs.length))
        .catch(() => {});
    }, [])
  );

  // ── Catálogo ────────────────────────────────────────────────────────────────

  const onRetryMetadata = React.useCallback(async () => {
    Alert.alert(
      'Completar fichas incompletas',
      'Se buscarán los datos que falten (año, género, sinopsis…) en los juegos pendientes o parciales, sin cambiar tus portadas ni tus títulos guardados. ¿Continuar?',
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Completar',
          onPress: async () => {
            setRetryRunning(true);
            setRetryProgress('Cargando catálogo...');
            try {
              await initDatabase();
              const games: GameRecord[] = await getGames();
              const pending = games.filter((g) => g.metadataStatus !== 'resolved');
              if (pending.length === 0) {
                Alert.alert('Sin pendientes', 'Todos los juegos tienen metadatos completos.');
                return;
              }

              const statusRank: Record<GameRecord['metadataStatus'], number> = {
                error: 0,
                pending: 1,
                partial: 2,
                resolved: 3,
              };
              const isUnknown = (v: string | null | undefined) =>
                !v || v.trim() === '' || v.toLowerCase().includes('desconocida') || v.toLowerCase().startsWith('juego ');

              let done = 0;
              for (const game of pending) {
                done++;
                setRetryProgress(`Procesando ${done}/${pending.length}: ${game.title}`);
                const resolved = await resolveMetadata({
                  barcode: game.barcode ?? undefined,
                  titleHint: game.title,
                  platformHint: game.platform,
                  yearHint: game.releaseYear ?? undefined,
                  fetchCovers: false,
                });
                if (resolved.status === 'error' || resolved.source === 'local') {
                  continue;
                }
                const upgrade = statusRank[resolved.status] >= statusRank[game.metadataStatus];

                const merged = {
                  title: game.title,
                  platform:
                    isUnknown(game.platform) && upgrade && !isUnknown(resolved.platform)
                      ? resolved.platform
                      : game.platform,
                  version: resolved.version ?? game.version,
                  releaseYear: resolved.releaseYear ?? game.releaseYear,
                  genre: resolved.genre ?? game.genre,
                  developer: resolved.developer ?? game.developer,
                  publisher: resolved.publisher ?? game.publisher,
                  description: resolved.description ?? game.description,
                  rating: resolved.rating ?? game.rating,
                  franchise: resolved.franchise ?? game.franchise,
                  coverUrl: game.coverUrl,
                  headerImageUrl: game.headerImageUrl,
                };

                await updateGameMetadata(game.id, {
                  ...merged,
                  metadataStatus: deriveMetadataStatusFromGameFields(merged),
                  metadataSource: upgrade ? resolved.source : game.metadataSource,
                  lastError: null,
                });
                enqueueCoverThumbCache(game.id, game.coverUrl ?? null);
              }
              setRetryProgress('');
              Alert.alert(
                'Listo',
                `Se procesaron ${pending.length} juego(s). Los nombres guardados no se han modificado.`
              );
            } catch {
              Alert.alert('Error', 'No se pudo completar el reintento.');
            } finally {
              setRetryRunning(false);
              setRetryProgress('');
              getGames().then((gs) => setGameCount(gs.length)).catch(() => {});
            }
          },
        },
      ]
    );
  }, []);

  const COVER_BATCH_DELAY_MS = 120;

  const onDownloadCoverBatch = React.useCallback(() => {
    Alert.alert(
      'Guardar carátulas sin conexión',
      'Se buscarán las carátulas que falten y se guardarán en el teléfono para verlas sin conexión. En colecciones grandes puede tardar unos minutos. ¿Continuar?',
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Descargar',
          onPress: () => {
            void (async () => {
              setCoverDlRunning(true);
              setCoverDlProgress('Preparando…');
              try {
                await initDatabase();
                const coverPrefsBatch = await loadCoverSourcePreferences();
                const all = await getGames();
                const targets = all.filter((g) => {
                  const http = g.coverUrl?.trim().match(/^https?:\/\//i);
                  return http || (g.title?.trim().length ?? 0) > 0;
                });
                if (targets.length === 0) {
                  Alert.alert(
                    'Nada que procesar',
                    'No hay juegos con título ni URL de carátula. Añade al menos el nombre del juego.'
                  );
                  return;
                }
                let i = 0;
                for (const g of targets) {
                  i++;
                  setCoverDlProgress(`${i}/${targets.length}: ${g.title}`);
                  let url: string | null = g.coverUrl?.trim().match(/^https?:\/\//i) ? g.coverUrl!.trim() : null;
                  // Carátulas del VPS: refresca la versión (?v=) para no ver la imagen antigua en caché.
                  if (url) url = await withVpsCoverVersion(url);
                  if (!url && g.title?.trim()) {
                    url = await resolvePreferredCoverUrl(g.title, g.platform, null, coverPrefsBatch);
                  }
                  const coverToStore = (url ?? g.coverUrl)?.trim() || null;
                  await updateGameMetadata(g.id, {
                    title: g.title,
                    platform: g.platform,
                    version: g.version,
                    releaseYear: g.releaseYear,
                    genre: g.genre,
                    developer: g.developer,
                    publisher: g.publisher,
                    description: g.description,
                    rating: g.rating,
                    franchise: g.franchise,
                    coverUrl: coverToStore,
                    headerImageUrl: g.headerImageUrl,
                    metadataStatus: deriveMetadataStatusFromGameFields({
                      title: g.title,
                      platform: g.platform,
                      coverUrl: coverToStore,
                      releaseYear: g.releaseYear,
                      genre: g.genre,
                      developer: g.developer,
                      publisher: g.publisher,
                      description: g.description,
                    }),
                    metadataSource: g.metadataSource,
                    lastError: g.lastError,
                  });
                  if (coverToStore) {
                    await scheduleCoverThumbCache(g.id, coverToStore);
                  }
                  if (i < targets.length) {
                    await new Promise((r) => setTimeout(r, COVER_BATCH_DELAY_MS));
                  }
                }
                Alert.alert('Listo', `Se han revisado y guardado las carátulas de ${targets.length} juego(s).`);
              } catch {
                Alert.alert('Error', 'No se completó la descarga en lote.');
              } finally {
                setCoverDlRunning(false);
                setCoverDlProgress('');
              }
            })();
          },
        },
      ]
    );
  }, []);

  const onBatchUpdateValue = React.useCallback(async () => {
    const prefs = await loadValueSourcePreferences();
    const anyEnabled = prefs.order.some((id) => prefs.enabled[id]);
    if (!anyEnabled) {
      Alert.alert(
        'Valoración desactivada',
        'Activa al menos una fuente en Ajustes → Conexiones avanzadas → Fuentes de valor.'
      );
      return;
    }

    Alert.alert(
      'Actualizar precios estimados',
      'Se consultará el valor orientativo de tus juegos usando las fuentes activas. En colecciones grandes puede tardar varios minutos. ¿Continuar?',
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Actualizar',
          onPress: async () => {
            setValueBatchRunning(true);
            setValueBatchProgress('Cargando catálogo...');
            try {
              const creds = await getApiCredentials();
              const games = await getGames();
              
              if (games.length === 0) {
                Alert.alert('Catálogo vacío', 'No hay juegos para actualizar.');
                return;
              }

              let i = 0;
              for (const g of games) {
                i++;
                setValueBatchProgress(`Procesando ${i}/${games.length}: ${g.title}`);
                
                try {
                  const res = await resolveValueEstimateFromPreferences({
                    title: g.title,
                    platform: g.platform,
                    barcode: g.barcode,
                    discOnly: g.discOnly === 1,
                    creds,
                    prefs,
                  });
                  
                  if (res) {
                    await updateGameValueEstimate(g.id, {
                      valueCents: res.cents,
                      valueCurrency: res.currency,
                      valueSource: res.source,
                      valueUpdatedAt: new Date().toISOString(),
                    });
                  }
                } catch (e) {
                  // Continuar con el siguiente en caso de error individual
                }
                
                // Pausa de 1 segundo (1000ms) para respetar rate limits de terceros
                if (i < games.length) {
                  await new Promise((r) => setTimeout(r, 1000));
                }
              }
              Alert.alert('Hecho', `Se procesaron ${games.length} juego(s) para actualizar su valor.`);
            } catch {
              Alert.alert('Error', 'No se pudo completar la actualización en lote.');
            } finally {
              setValueBatchRunning(false);
              setValueBatchProgress('');
              getGames().then((gs) => setGameCount(gs.length)).catch(() => {});
            }
          }
        }
      ]
    );
  }, []);

  const onCleanDuplicates = React.useCallback(() => {
    Alert.alert(
      'Eliminar juegos repetidos',
      '¿Quieres borrar las fichas duplicadas que compartan el mismo código de barras? Se conservará la primera ficha de cada código.',
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Eliminar repetidos',
          style: 'destructive',
          onPress: () => {
            removeDuplicatedBarcodes()
              .then(() => getGames())
              .then((gs) => {
                setGameCount(gs.length);
                Alert.alert('Listo', 'Juegos repetidos eliminados.');
              })
              .catch(() => Alert.alert('Error', 'No se pudieron eliminar los duplicados.'));
          },
        },
      ]
    );
  }, []);

  const onExport = React.useCallback(async () => {
    try {
      const result = await exportCatalogAsJson();
      if (!result.shared) {
        Alert.alert('Exportado', `Archivo generado en:\n${result.fileUri}`);
      }
    } catch {
      Alert.alert('Error', 'No se pudo exportar el catálogo.');
    }
  }, []);

  const onImportCatalog = React.useCallback(() => {
    void (async () => {
      try {
        const pick = await DocumentPicker.getDocumentAsync({
          type: ['application/json', 'text/plain', 'text/csv', 'text/comma-separated-values', '*/*'],
          copyToCacheDirectory: true,
        });
        if (pick.canceled || !pick.assets?.[0]?.uri) return;

        setImportRunning(true);
        setImportProgress('Leyendo archivo…');

        const text = await FileSystem.readAsStringAsync(pick.assets[0].uri, {
          encoding: FileSystem.EncodingType.UTF8,
        });

        setImportProgress('Analizando contenido…');
        const parsed = parseCatalogImport(text);

        if (parsed.rows.length === 0) {
          setImportProgress('');
          setImportRunning(false);
          const head =
            parsed.notes.length > 0
              ? `${parsed.notes.join('\n')}\n\n`
              : 'No se encontraron juegos válidos en el archivo (revisa cabeceras y contenido).\n\n';
          Alert.alert('Archivo no importable', head + IMPORT_HELP_INVALID_FILE);
          return;
        }

        const originLabel =
          parsed.source === 'coverlens'
            ? 'JSON CoverLens'
            : parsed.source === 'playnite_csv'
              ? 'CSV Playnite (Library Exporter Advanced)'
              : parsed.source === 'playnite'
                ? 'JSON tipo Playnite'
                : 'JSON genérico';
        const noteExtra = parsed.notes.length > 0 ? `\n\n${parsed.notes.join('\n')}` : '';

        setImportProgress('');
        setImportRunning(false);

        Alert.alert(
          'Importar catálogo',
          `Origen detectado: ${originLabel}\nJuegos a importar: ${parsed.rows.length}.${noteExtra}\n\n` +
            'Se omitirán duplicados (mismo título y plataforma, o mismo código de barras). ¿Continuar?',
          [
            { text: 'Cancelar', style: 'cancel' },
            {
              text: 'Importar',
              onPress: () => {
                void (async () => {
                  setImportRunning(true);
                  setImportProgress(`Importando 0 / ${parsed.rows.length}…`);
                  try {
                    await initDatabase();
                    const res = await importCatalogRows(parsed.rows, {
                      skipDuplicates: true,
                      onProgress: (done, total) => {
                        setImportProgress(`Importando ${done} / ${total}…`);
                      },
                    });
                    for (const t of res.newThumbnails) {
                      enqueueCoverThumbCache(t.id, t.coverUrl);
                    }
                    const gs = await getGames();
                    setGameCount(gs.length);
                    Alert.alert(
                      'Importación terminada',
                      `Importados: ${res.imported}\nOmitidos (duplicado): ${res.skippedDuplicates}\nFilas inválidas: ${res.skippedInvalid}`
                    );
                  } catch {
                    Alert.alert('Error', 'No se pudo completar la importación.');
                  } finally {
                    setImportProgress('');
                    setImportRunning(false);
                  }
                })();
              },
            },
          ]
        );
      } catch (e) {
        setImportProgress('');
        setImportRunning(false);
        const msg = e instanceof Error ? e.message : String(e);
        const isJsonErr = msg.toLowerCase().includes('json');
        Alert.alert(
          'No se pudo leer el archivo',
          (isJsonErr ? `${msg}\n\n` : 'Comprueba que sea un .json de CoverLens o un .csv de Playnite.\n\n') +
            IMPORT_HELP_INVALID_FILE
        );
      }
    })();
  }, []);

  // ── APIs ────────────────────────────────────────────────────────────────────

  const onSave = React.useCallback(async () => {
    setSaving(true);
    try {
      await saveApiCredentials(form);
      invalidateIgdbImageCredentialsCache();
      Alert.alert('Guardado', 'Credenciales guardadas correctamente.');
    } catch {
      Alert.alert('Error', 'No se pudo guardar la configuración.');
    } finally {
      setSaving(false);
    }
  }, [form]);

  const onEmptyCatalog = React.useCallback(() => {
    Alert.alert(
      'Vaciar catálogo',
      'Se borrarán todos los juegos de este dispositivo (títulos, metadatos y miniaturas guardadas). Las credenciales de Ajustes no se tocan. No hay vuelta atrás.\n\n¿Quieres continuar?',
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Continuar',
          style: 'destructive',
          onPress: () => {
            Alert.alert(
              'Última confirmación',
              '¿Eliminar por completo el catálogo? Exporta una copia antes si la necesitas.',
              [
                { text: 'Cancelar', style: 'cancel' },
                {
                  text: 'Vaciar catálogo',
                  style: 'destructive',
                  onPress: () => {
                    void (async () => {
                      try {
                        await initDatabase();
                        const n = await deleteAllGames();
                        setGameCount(0);
                        Alert.alert('Hecho', n > 0 ? `Se eliminaron ${n} juego(s).` : 'El catálogo ya estaba vacío.');
                      } catch {
                        Alert.alert('Error', 'No se pudo vaciar el catálogo.');
                      }
                    })();
                  },
                },
              ]
            );
          },
        },
      ]
    );
  }, []);

  const onClear = React.useCallback(() => {
    Alert.alert('Limpiar credenciales', '¿Eliminar todas las credenciales guardadas?', [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Limpiar',
        style: 'destructive',
        onPress: async () => {
          await clearApiCredentials();
          invalidateIgdbImageCredentialsCache();
          setForm({
            screenScraperUsername: '',
            screenScraperPassword: '',
            screenScraperDevId: '',
            screenScraperDevPassword: '',
            steamGridDbApiKey: '',
            igdbClientId: '',
            igdbClientSecret: '',
            priceChartingToken: '',
            ebayClientId: '',
            ebayClientSecret: '',
            ebayMarketplaceId: 'EBAY_ES',
            gameUpcApiKey: '',
          });
          Alert.alert('Listo', 'Credenciales eliminadas.');
        },
      },
    ]);
  }, []);

  const onReplayOnboarding = React.useCallback(() => {
    Alert.alert(
      'Repetir configuración inicial',
      'Se abrirá la guía inicial para volver a rellenar los campos importantes. Puedes ajustar cualquier dato allí y se guardará en Ajustes.',
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Abrir guía',
          onPress: async () => {
            await setOnboardingDone(false);
            router.replace('/onboarding');
          },
        },
      ]
    );
  }, [router]);

  const onReplayFirstRunTour = React.useCallback(() => {
    Alert.alert(
      'Guía práctica (escáner)',
      'Te mostraremos de nuevo los pasos: Escaner → código de barras → abrir juego → actualizar portadas.',
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Empezar',
          onPress: async () => {
            await restartTour();
            router.replace('/(tabs)/escaner');
          },
        },
      ]
    );
  }, [restartTour, router]);

  const appendLog = React.useCallback((msg: string) => {
    setDiagLog((prev) => [...prev, msg]);
  }, []);

  const onDiagnostic = React.useCallback(async () => {
    setDiagLog([]);
    setDiagRunning(true);
    try {
      await saveApiCredentials(form);
      invalidateIgdbImageCredentialsCache();
      appendLog('── Diagnóstico ──');
      appendLog(`IGDB Client ID: ${form.igdbClientId || '(vacío)'}`);
      appendLog(`IGDB Secret: ${form.igdbClientSecret ? '***' : '(vacío)'}`);
      appendLog(`ScreenScraper: ${form.screenScraperUsername || '(vacío)'}`);
      appendLog('');

      if (form.igdbClientId && form.igdbClientSecret) {
        appendLog('TEST IGDB — obteniendo token...');
        try {
          const tokenRes = await fetch(
            `https://id.twitch.tv/oauth2/token?client_id=${encodeURIComponent(form.igdbClientId)}&client_secret=${encodeURIComponent(form.igdbClientSecret)}&grant_type=client_credentials`,
            { method: 'POST' }
          );
          appendLog(`  Token HTTP ${tokenRes.status}`);
          if (tokenRes.ok) {
            const tokenData = (await tokenRes.json()) as { access_token: string };
            appendLog('  Token OK. Buscando "Gears of War"...');
            const searchRes = await fetch('https://api.igdb.com/v4/games', {
              method: 'POST',
              headers: {
                'Client-ID': form.igdbClientId,
                Authorization: `Bearer ${tokenData.access_token}`,
                'Content-Type': 'text/plain',
              },
              body: 'search "gears of war"; fields name,platforms.name; limit 5;',
            });
            appendLog(`  Búsqueda HTTP ${searchRes.status}`);
            const games = (await searchRes.json()) as { name?: string }[];
            if (Array.isArray(games) && games.length > 0) {
              appendLog(`  Resultados: ${games.map((g) => g.name).join(', ')}`);
              appendLog('  ✓ IGDB funciona correctamente');
            } else {
              appendLog(`  Respuesta: ${JSON.stringify(games).slice(0, 200)}`);
            }
          } else {
            appendLog(`  Error: ${(await tokenRes.text()).slice(0, 200)}`);
          }
        } catch (e) {
          appendLog(`  Error de red: ${String(e).slice(0, 100)}`);
        }
      } else {
        appendLog('IGDB: sin credenciales configuradas.');
      }

      appendLog('');
      if (form.priceChartingToken.trim()) {
        appendLog('TEST PriceCharting (búsqueda "mario 64")...');
        try {
          const pc = await fetchPriceChartingProduct(form.priceChartingToken, { query: 'mario 64' });
          if (pc && (pc.cibCents != null || pc.looseCents != null)) {
            appendLog(`  OK — ${pc.productName ?? '?'} / ${pc.consoleName ?? '?'}`);
          } else {
            appendLog('  Sin datos o token inválido');
          }
        } catch (e) {
          appendLog(`  Error: ${String(e).slice(0, 120)}`);
        }
      } else {
        appendLog('PriceCharting: sin token.');
      }

      appendLog('');
      if (form.ebayClientId.trim() && form.ebayClientSecret.trim()) {
        appendLog('TEST eBay — token de aplicación...');
        appendLog(
          ebayUsesSandbox(form.ebayClientId)
            ? '  Entorno: sandbox → api.sandbox.ebay.com'
            : '  Entorno: producción → api.ebay.com'
        );
        try {
          const ebayTok = await fetchEbayApplicationToken(form.ebayClientId, form.ebayClientSecret);
          if (ebayTok) {
            appendLog('  Token OK (Browse API)');
            const demo = buildEbaySearchQueries('The Legend of Zelda', 'Switch');
            appendLog(`  Ejemplo variantes de búsqueda: ${demo.slice(0, 5).join(' · ')}`);
          } else {
            appendLog('  No se pudo obtener token (revisa ID/Secret del mismo keyset)');
          }
        } catch (e) {
          appendLog(`  Error: ${String(e).slice(0, 120)}`);
        }
      } else {
        appendLog('eBay: sin Client ID / Secret.');
      }

      appendLog('');
      if (form.screenScraperUsername && form.screenScraperPassword) {
        appendLog('TEST ScreenScraper...');
        const params = new URLSearchParams({
          output: 'json', softname: 'CoverLens',
          ssid: form.screenScraperUsername, sspassword: form.screenScraperPassword,
        });
        if (form.screenScraperDevId) params.set('devid', form.screenScraperDevId);
        if (form.screenScraperDevPassword) params.set('devpassword', form.screenScraperDevPassword);
        try {
          const r = await fetch(`https://www.screenscraper.fr/api2/jeuRecherche.php?${params.toString()}&recherche=gears+of+war`);
          appendLog(`  HTTP ${r.status}: ${(await r.text()).slice(0, 150)}`);
        } catch (e) {
          appendLog(`  Error: ${String(e).slice(0, 100)}`);
        }
      }

      appendLog('');
      appendLog('── Fin del diagnóstico ──');
    } finally {
      setDiagRunning(false);
    }
  }, [form, appendLog]);

  const onCoverSourcesProbe = React.useCallback(async () => {
    setDiagLog([]);
    setCoverProbeRunning(true);
    try {
      await saveApiCredentials(form);
      invalidateIgdbImageCredentialsCache();
      const lines = await runCoverSourcesProbeLogLines();
      setDiagLog(lines);
    } catch (e) {
      setDiagLog([`Error: ${String(e).slice(0, 200)}`]);
    } finally {
      setCoverProbeRunning(false);
    }
  }, [form]);

  // ── Campo de formulario ─────────────────────────────────────────────────────

  const field = (label: string, key: keyof ApiCredentials, placeholder: string, secure = false) => (
    <View key={key}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        value={form[key]}
        onChangeText={(v) => setForm((p) => ({ ...p, [key]: v }))}
        style={styles.input}
        autoCapitalize="none"
        autoCorrect={false}
        secureTextEntry={secure}
        placeholder={placeholder}
        placeholderTextColor={theme.colors.textDim}
      />
    </View>
  );

  // ── Render ──────────────────────────────────────────────────────────────────

  const appVersion = Constants.expoConfig?.version ?? '1.0.5';

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <Pressable onPress={onTitleTap} accessibilityRole="header">
        <Text style={[styles.screenTitle, largeText && { fontSize: 27 }]}>Ajustes</Text>
      </Pressable>

      {/* ── 1. Apariencia y vista ───────────────────────────────────────────── */}
      <View style={styles.section}>
        <SectionHeader
          icon="eye-outline"
          title="Apariencia y vista"
          subtitle="Legibilidad y diseño del catálogo"
          largeText={largeText}
        />
        <View style={styles.divider} />

        <View style={styles.prefRowBlock}>
          <View style={styles.largeTextRow}>
            <View style={{ flex: 1, marginRight: 12 }}>
              <Text style={[styles.coverPrefLabel, largeText && { fontSize: 15 }]}>
                Texto grande
              </Text>
              <Text style={[styles.largeTextHint, largeText && { fontSize: 14, lineHeight: 19 }]}>
                Aumenta el tamaño de letra en fichas, filtros y ajustes
              </Text>
            </View>
            <Switch
              value={largeText}
              onValueChange={(v) => {
                setLargeText(v);
                void setLargeTextMode(v);
              }}
              trackColor={{ false: '#333', true: 'rgba(0,127,255,0.35)' }}
              thumbColor={largeText ? theme.colors.primary : '#888'}
              accessibilityLabel="Texto grande"
            />
          </View>
        </View>

        <View style={styles.prefRowBlock}>
          <Text style={[styles.coverPrefLabel, largeText && { fontSize: 15 }]}>
            Vista del catálogo
          </Text>
          <View style={styles.segmentedRow}>
            <TouchableOpacity
              style={[styles.segmentBtn, viewMode === 'grid' && styles.segmentBtnActive]}
              onPress={() => {
                setViewMode('grid');
                void setCatalogViewMode('grid');
              }}
              accessibilityRole="button"
              accessibilityState={{ selected: viewMode === 'grid' }}
            >
              <Ionicons
                name="grid-outline"
                size={16}
                color={viewMode === 'grid' ? theme.colors.primary : theme.colors.textDim}
              />
              <Text
                style={[
                  styles.segmentBtnText,
                  viewMode === 'grid' && styles.segmentBtnTextActive,
                  largeText && { fontSize: 15 },
                ]}
              >
                Cuadrícula
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.segmentBtn, viewMode === 'slide' && styles.segmentBtnActive]}
              onPress={() => {
                setViewMode('slide');
                void setCatalogViewMode('slide');
              }}
              accessibilityRole="button"
              accessibilityState={{ selected: viewMode === 'slide' }}
            >
              <Ionicons
                name="albums-outline"
                size={16}
                color={viewMode === 'slide' ? theme.colors.primary : theme.colors.textDim}
              />
              <Text
                style={[
                  styles.segmentBtnText,
                  viewMode === 'slide' && styles.segmentBtnTextActive,
                  largeText && { fontSize: 15 },
                ]}
              >
                Carrusel
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>

      {/* ── 2. Copia de seguridad e importación ─────────────────────────────── */}
      <View style={styles.section}>
        <SectionHeader
          icon="cloud-upload-outline"
          title="Copia de seguridad e importación"
          subtitle={`${gameCount} juego${gameCount !== 1 ? 's' : ''} en tu colección`}
          largeText={largeText}
        />
        <View style={styles.divider} />

        <ActionRow
          icon="share-outline"
          label="Guardar copia de seguridad (JSON)"
          hint="Guarda tus juegos para pasarlos a otro móvil o tener respaldo"
          onPress={onExport}
          largeText={largeText}
        />

        {importRunning && importProgress ? (
          <View style={styles.progressBox}>
            <ActivityIndicator color={theme.colors.primary} size="small" />
            <Text style={[styles.progressText, largeText && { fontSize: 14 }]} numberOfLines={3}>
              {importProgress}
            </Text>
          </View>
        ) : null}

        <ActionRow
          icon="download-outline"
          label="Restaurar o importar colección"
          hint="Desde una copia JSON de CoverLens o un CSV de Playnite"
          onPress={onImportCatalog}
          loading={importRunning}
          largeText={largeText}
        />

        <Pressable
          style={styles.guideToggle}
          onPress={() => setCatalogGuideOpen((o) => !o)}
          accessibilityRole="button"
          accessibilityState={{ expanded: catalogGuideOpen }}
          accessibilityLabel={
            catalogGuideOpen ? 'Ocultar ayuda para importar desde Playnite' : 'Mostrar ayuda para importar desde Playnite'
          }
        >
          <Ionicons
            name={catalogGuideOpen ? 'chevron-down' : 'chevron-forward'}
            size={18}
            color={theme.colors.primary}
          />
          <Text style={[styles.guideToggleText, largeText && { fontSize: 15 }]}>
            ¿Cómo importar desde Playnite?
          </Text>
        </Pressable>
        {catalogGuideOpen ? (
          <View style={styles.guideBox}>
            <Text style={[styles.guideTitle, styles.guideTitleFirst, largeText && { fontSize: 15 }]}>
              Copia propia de CoverLens
            </Text>
            <Text style={[styles.guideBody, largeText && { fontSize: 14, lineHeight: 20 }]}>
              Usa «Guardar copia de seguridad (JSON)» para exportar tus juegos y restaurarlos en cualquier otro teléfono.
            </Text>
            <Text style={[styles.guideTitle, largeText && { fontSize: 15 }]}>Desde Playnite (CSV)</Text>
            <Text style={[styles.guideBody, largeText && { fontSize: 14, lineHeight: 20 }]}>
              1) En Playnite, instala la extensión «Library Exporter Advanced» (menú de complementos).{'\n'}
              2) Exporta la biblioteca a CSV. Como mínimo debe incluir las columnas «Nombre» y «Plataformas».{'\n'}
              3) Pasa el archivo .csv al teléfono y elígelo arriba en «Restaurar o importar colección».{'\n'}
              4) Después, usa «Completar fichas incompletas» y «Guardar carátulas sin conexión» justo abajo.
            </Text>
          </View>
        ) : null}
      </View>

      {/* ── 3. Mantenimiento de la colección ────────────────────────────────── */}
      <View style={styles.section}>
        <SectionHeader
          icon="build-outline"
          title="Mantenimiento de la colección"
          subtitle="Úsalo si faltan datos, portadas o precios tras importar muchos juegos"
          largeText={largeText}
        />
        <View style={styles.divider} />

        {retryRunning && retryProgress ? (
          <View style={styles.progressBox}>
            <ActivityIndicator color={theme.colors.primary} size="small" />
            <Text style={[styles.progressText, largeText && { fontSize: 14 }]} numberOfLines={2}>
              {retryProgress}
            </Text>
          </View>
        ) : null}

        {coverDlRunning && coverDlProgress ? (
          <View style={styles.progressBox}>
            <ActivityIndicator color={theme.colors.primary} size="small" />
            <Text style={[styles.progressText, largeText && { fontSize: 14 }]} numberOfLines={2}>
              {coverDlProgress}
            </Text>
          </View>
        ) : null}

        {valueBatchRunning && valueBatchProgress ? (
          <View style={styles.progressBox}>
            <ActivityIndicator color={theme.colors.primary} size="small" />
            <Text style={[styles.progressText, largeText && { fontSize: 14 }]} numberOfLines={2}>
              {valueBatchProgress}
            </Text>
          </View>
        ) : null}

        <ActionRow
          icon="refresh-circle-outline"
          label="Completar fichas incompletas"
          hint="Rellena año, género o sinopsis que falten sin cambiar tus portadas"
          onPress={onRetryMetadata}
          loading={retryRunning}
          largeText={largeText}
        />
        <ActionRow
          icon="cloud-download-outline"
          label="Guardar carátulas para ver sin conexión"
          hint="Descarga las imágenes al teléfono (puede tardar en colecciones grandes)"
          onPress={onDownloadCoverBatch}
          loading={coverDlRunning || retryRunning || importRunning || valueBatchRunning}
          largeText={largeText}
        />
        <ActionRow
          icon="pricetag-outline"
          label="Actualizar precios estimados"
          hint="Calcula el valor orientativo de toda la colección"
          onPress={onBatchUpdateValue}
          loading={valueBatchRunning || coverDlRunning || retryRunning || importRunning}
          largeText={largeText}
        />
        <ActionRow
          icon="duplicate-outline"
          label="Eliminar juegos repetidos"
          hint="Quita fichas duplicadas con el mismo código de barras"
          onPress={onCleanDuplicates}
          largeText={largeText}
        />
      </View>

      {/* ── 4. Ayuda y guías ────────────────────────────────────────────────── */}
      <View style={styles.section}>
        <SectionHeader
          icon="help-circle-outline"
          title="Ayuda y guías"
          subtitle="Aprende a usar el escáner, las fichas y los filtros"
          largeText={largeText}
        />
        <View style={styles.divider} />

        <ActionRow
          icon="book-outline"
          label="Guía de uso de CoverLens"
          hint="Manual paso a paso: colección, escáner, Lote IA y fichas"
          onPress={() => router.push('/documentacion-usuario')}
          largeText={largeText}
        />
        <ActionRow
          icon="school-outline"
          label="Ver bienvenida inicial"
          hint="Repite el asistente inicial de presentación y claves"
          onPress={onReplayOnboarding}
          largeText={largeText}
        />
        <ActionRow
          icon="hand-left-outline"
          label="Repetir tour del escáner"
          hint="Muestra de nuevo las indicaciones rápidas sobre el escáner"
          onPress={onReplayFirstRunTour}
          largeText={largeText}
        />
      </View>

      {/* ── 5. Conexiones avanzadas (opcional) ──────────────────────────────── */}
      <View style={styles.section}>
        <Pressable
          style={styles.apisMetadataToggle}
          onPress={() => setApisMetadataOpen((o) => !o)}
          accessibilityRole="button"
          accessibilityState={{ expanded: apisMetadataOpen }}
          accessibilityLabel={
            apisMetadataOpen
              ? 'Ocultar conexiones avanzadas'
              : 'Mostrar conexiones avanzadas opcionales'
          }
        >
          <Ionicons
            name={apisMetadataOpen ? 'chevron-down' : 'chevron-forward'}
            size={20}
            color={theme.colors.primary}
            style={{ marginTop: 1 }}
          />
          <View style={{ flex: 1 }}>
            <Text style={[styles.guideToggleText, largeText && { fontSize: 16 }]}>
              Conexiones avanzadas (opcional)
            </Text>
            <Text style={[styles.apisCollapseSubtitle, largeText && { fontSize: 13.5, lineHeight: 19 }]}>
              CoverLens funciona de serie sin configurar nada. Abre aquí solo si quieres añadir tus claves (IGDB, SteamGridDB, eBay…) o cambiar el orden de fuentes.
            </Text>
          </View>
        </Pressable>

        {apisMetadataOpen ? (
          <>
            <View style={styles.divider} />

            {/* Orden de portadas */}
            <View style={styles.coverPrefSection}>
              <TouchableOpacity
                style={styles.collapsibleHeader}
                onPress={() => setPortadasOpen(!portadasOpen)}
                accessibilityRole="button"
                accessibilityState={{ expanded: portadasOpen }}
              >
                <Text style={[styles.coverPrefSectionTitle, largeText && { fontSize: 15.5 }]}>
                  Orden de fuentes: Portadas
                </Text>
                <Ionicons
                  name={portadasOpen ? 'chevron-up' : 'chevron-down'}
                  size={20}
                  color={theme.colors.textDim}
                />
              </TouchableOpacity>
              {portadasOpen && (
                <View>
                  <Text style={[styles.coverPrefSectionHint, largeText && { fontSize: 13.5, lineHeight: 19 }]}>
                    Las fuentes activas arriba se prueban antes. CoverLens viene incluido; el resto son opcionales con clave.
                  </Text>
                  {coverPrefs.order
                    .filter((id) => id !== 'gameplaystores')
                    .map((id, index, arr) => (
                      <View key={id} style={styles.coverPrefRow}>
                        <View style={{ flex: 1, marginRight: 8 }}>
                          <Text style={[styles.coverPrefLabel, largeText && { fontSize: 14.5 }]}>
                            {COVER_PROVIDER_LABELS[id]}
                          </Text>
                        </View>
                        <View style={styles.coverPrefControls}>
                          <TouchableOpacity
                            onPress={() => void persistCoverPrefs(moveCoverProvider(coverPrefs, id, 'up'))}
                            disabled={index === 0}
                            hitSlop={8}
                            accessibilityRole="button"
                            accessibilityLabel={`Subir ${COVER_PROVIDER_LABELS[id]}`}
                          >
                            <Ionicons
                              name="chevron-up"
                              size={22}
                              color={index === 0 ? '#333' : theme.colors.primary}
                            />
                          </TouchableOpacity>
                          <TouchableOpacity
                            onPress={() => void persistCoverPrefs(moveCoverProvider(coverPrefs, id, 'down'))}
                            disabled={index === arr.length - 1}
                            hitSlop={8}
                            accessibilityRole="button"
                            accessibilityLabel={`Bajar ${COVER_PROVIDER_LABELS[id]}`}
                          >
                            <Ionicons
                              name="chevron-down"
                              size={22}
                              color={index === arr.length - 1 ? '#333' : theme.colors.primary}
                            />
                          </TouchableOpacity>
                          <Switch
                            value={coverPrefs.enabled[id]}
                            onValueChange={(v) =>
                              void persistCoverPrefs({
                                ...coverPrefs,
                                enabled: { ...coverPrefs.enabled, [id]: v },
                              })
                            }
                            trackColor={{ false: '#333', true: 'rgba(0,127,255,0.35)' }}
                            thumbColor={coverPrefs.enabled[id] ? theme.colors.primary : '#888'}
                            accessibilityLabel={`Fuente ${COVER_PROVIDER_LABELS[id]}`}
                          />
                        </View>
                      </View>
                    ))}
                </View>
              )}
            </View>

            {/* Orden de metadatos */}
            <View style={styles.coverPrefSection}>
              <TouchableOpacity
                style={styles.collapsibleHeader}
                onPress={() => setMetadatosOpen(!metadatosOpen)}
                accessibilityRole="button"
                accessibilityState={{ expanded: metadatosOpen }}
              >
                <Text style={[styles.coverPrefSectionTitle, largeText && { fontSize: 15.5 }]}>
                  Orden de fuentes: Datos de ficha
                </Text>
                <Ionicons
                  name={metadatosOpen ? 'chevron-up' : 'chevron-down'}
                  size={20}
                  color={theme.colors.textDim}
                />
              </TouchableOpacity>
              {metadatosOpen && (
                <View>
                  <Text style={[styles.coverPrefSectionHint, largeText && { fontSize: 13.5, lineHeight: 19 }]}>
                    La primera fuente activa marca título y plataforma; las siguientes completan el resto de datos que falten.
                  </Text>
                  {metadataPrefs.order
                    .filter((id) => id !== 'gameplaystores')
                    .map((id, index, arr) => (
                      <View key={id} style={styles.coverPrefRow}>
                        <View style={{ flex: 1, marginRight: 8 }}>
                          <Text style={[styles.coverPrefLabel, largeText && { fontSize: 14.5 }]}>
                            {METADATA_PROVIDER_LABELS[id]}
                          </Text>
                        </View>
                        <View style={styles.coverPrefControls}>
                          <TouchableOpacity
                            onPress={() =>
                              void persistMetadataPrefs(moveMetadataProvider(metadataPrefs, id, 'up'))
                            }
                            disabled={index === 0}
                            hitSlop={8}
                            accessibilityRole="button"
                            accessibilityLabel={`Subir ${METADATA_PROVIDER_LABELS[id]}`}
                          >
                            <Ionicons
                              name="chevron-up"
                              size={22}
                              color={index === 0 ? '#333' : theme.colors.primary}
                            />
                          </TouchableOpacity>
                          <TouchableOpacity
                            onPress={() =>
                              void persistMetadataPrefs(moveMetadataProvider(metadataPrefs, id, 'down'))
                            }
                            disabled={index === arr.length - 1}
                            hitSlop={8}
                            accessibilityRole="button"
                            accessibilityLabel={`Bajar ${METADATA_PROVIDER_LABELS[id]}`}
                          >
                            <Ionicons
                              name="chevron-down"
                              size={22}
                              color={index === arr.length - 1 ? '#333' : theme.colors.primary}
                            />
                          </TouchableOpacity>
                          <Switch
                            value={metadataPrefs.enabled[id]}
                            onValueChange={(v) =>
                              void persistMetadataPrefs({
                                ...metadataPrefs,
                                enabled: { ...metadataPrefs.enabled, [id]: v },
                              })
                            }
                            trackColor={{ false: '#333', true: 'rgba(0,127,255,0.35)' }}
                            thumbColor={metadataPrefs.enabled[id] ? theme.colors.primary : '#888'}
                            accessibilityLabel={`Metadatos: ${METADATA_PROVIDER_LABELS[id]}`}
                          />
                        </View>
                      </View>
                    ))}
                </View>
              )}
            </View>

            {/* Orden de valor económico */}
            <View style={styles.coverPrefSection}>
              <TouchableOpacity
                style={styles.collapsibleHeader}
                onPress={() => setValorOpen(!valorOpen)}
                accessibilityRole="button"
                accessibilityState={{ expanded: valorOpen }}
              >
                <Text style={[styles.coverPrefSectionTitle, largeText && { fontSize: 15.5 }]}>
                  Orden de fuentes: Valor estimado
                </Text>
                <Ionicons
                  name={valorOpen ? 'chevron-up' : 'chevron-down'}
                  size={20}
                  color={theme.colors.textDim}
                />
              </TouchableOpacity>
              {valorOpen && (
                <View>
                  <Text style={[styles.coverPrefSectionHint, largeText && { fontSize: 13.5, lineHeight: 19 }]}>
                    CoverLens incluye valor orientativo en EUR. PriceCharting y eBay son opcionales con tus credenciales.
                  </Text>
                  {valuePrefs.order
                    .filter((id) => id !== 'gameplaystores')
                    .map((id, index, arr) => (
                      <View key={id} style={styles.coverPrefRow}>
                        <View style={{ flex: 1, marginRight: 8 }}>
                          <Text style={[styles.coverPrefLabel, largeText && { fontSize: 14.5 }]}>
                            {VALUE_PROVIDER_LABELS[id]}
                          </Text>
                        </View>
                        <View style={styles.coverPrefControls}>
                          <TouchableOpacity
                            onPress={() => void persistValuePrefs(moveValueProvider(valuePrefs, id, 'up'))}
                            disabled={index === 0}
                            hitSlop={8}
                            accessibilityRole="button"
                            accessibilityLabel={`Subir ${VALUE_PROVIDER_LABELS[id]}`}
                          >
                            <Ionicons
                              name="chevron-up"
                              size={22}
                              color={index === 0 ? '#333' : theme.colors.primary}
                            />
                          </TouchableOpacity>
                          <TouchableOpacity
                            onPress={() => void persistValuePrefs(moveValueProvider(valuePrefs, id, 'down'))}
                            disabled={index === arr.length - 1}
                            hitSlop={8}
                            accessibilityRole="button"
                            accessibilityLabel={`Bajar ${VALUE_PROVIDER_LABELS[id]}`}
                          >
                            <Ionicons
                              name="chevron-down"
                              size={22}
                              color={index === arr.length - 1 ? '#333' : theme.colors.primary}
                            />
                          </TouchableOpacity>
                          <Switch
                            value={valuePrefs.enabled[id]}
                            onValueChange={(v) =>
                              void persistValuePrefs({
                                ...valuePrefs,
                                enabled: { ...valuePrefs.enabled, [id]: v },
                              })
                            }
                            trackColor={{ false: '#333', true: 'rgba(0,127,255,0.35)' }}
                            thumbColor={valuePrefs.enabled[id] ? theme.colors.primary : '#888'}
                            accessibilityLabel={`Fuente valor ${VALUE_PROVIDER_LABELS[id]}`}
                          />
                        </View>
                      </View>
                    ))}
                </View>
              )}
            </View>

            {/* IGDB */}
            <View style={styles.subsection}>
              <View style={styles.subsectionHeader}>
                <Text style={styles.subsectionTitle}>IGDB — datos extra de ficha</Text>
                <View style={styles.badge}>
                  <Text style={styles.badgeText}>Recomendado</Text>
                </View>
              </View>
              <Text style={styles.sectionHint}>
                Opcional: con tu Client ID y Secret gratuitos de Twitch puedes completar año, género, sinopsis y nota.
              </Text>
              {field('Client ID *', 'igdbClientId', 'xxxxxxxxxxxxxxxx')}
              {field('Client Secret *', 'igdbClientSecret', 'xxxxxxxxxxxxxxxx', true)}
              <TouchableOpacity onPress={() => void Linking.openURL(providerLinks.igdb)}>
                <Text style={styles.link}>Crear app en Twitch Dev Console →</Text>
              </TouchableOpacity>
            </View>

            {/* SteamGridDB */}
            <View style={styles.subsection}>
              <View style={styles.subsectionHeader}>
                <Text style={styles.subsectionTitle}>SteamGridDB — carátulas extra</Text>
                <View style={styles.badgeRecommended}>
                  <Text style={styles.badgeRecommendedText}>Recomendado</Text>
                </View>
              </View>
              <Text style={styles.sectionHint}>
                Portadas alternativas en buena resolución cuando falten o quieras cambiarlas.
              </Text>
              {field('API Key', 'steamGridDbApiKey', 'tu-api-key')}
              <TouchableOpacity onPress={() => void Linking.openURL(providerLinks.steamGridDb)}>
                <Text style={styles.link}>Obtener API key →</Text>
              </TouchableOpacity>
            </View>

            {/* ScreenScraper */}
            <View style={styles.subsection}>
              <View style={styles.subsectionHeader}>
                <Text style={styles.subsectionTitle}>ScreenScraper — respaldo retro</Text>
                <View style={styles.badgeOptional}>
                  <Text style={styles.badgeOptionalText}>Opcional</Text>
                </View>
              </View>
              <Text style={styles.sectionHint}>
                Útil para consolas clásicas. Usa tu usuario y contraseña de screenscraper.fr.
              </Text>
              {field('Usuario', 'screenScraperUsername', 'tu-usuario')}
              {field('Password', 'screenScraperPassword', 'tu-password', true)}
              {field('Dev ID (opcional)', 'screenScraperDevId', 'dev-id')}
              {field('Dev Password (opcional)', 'screenScraperDevPassword', 'dev-password', true)}
              <TouchableOpacity onPress={() => void Linking.openURL(providerLinks.screenScraper)}>
                <Text style={styles.link}>Crear cuenta ScreenScraper →</Text>
              </TouchableOpacity>
            </View>

            {/* Cotización */}
            <View style={styles.subsection}>
              <View style={styles.subsectionHeader}>
                <Text style={styles.subsectionTitle}>Cotización — PriceCharting y eBay</Text>
                <View style={styles.badgeOptional}>
                  <Text style={styles.badgeOptionalText}>Opcional</Text>
                </View>
              </View>
              <Text style={styles.sectionHint}>
                No hace falta para catalogar ni para portadas. PriceCharting Pro aporta guía de precios en USD y eBay calcula la mediana de anuncios activos en el marketplace elegido.
              </Text>
              <Text style={[styles.sectionHint, styles.valueDisclaimerHint]}>
                {VALUE_ESTIMATE_DISCLAIMER_FULL}
              </Text>
              {field('PriceCharting token', 'priceChartingToken', 'token de la suscripción Pro', true)}
              <TouchableOpacity onPress={() => void Linking.openURL(providerLinks.priceCharting)}>
                <Text style={styles.link}>PriceCharting Pro / API →</Text>
              </TouchableOpacity>
              <Text style={[styles.sectionHint, { marginTop: 10 }]}>
                Para eBay necesitas crear una app gratuita en eBay Developers y copiar aquí su Client ID y Client Secret (no tu contraseña de comprador).
              </Text>
              {field('eBay Client ID', 'ebayClientId', 'App Client ID (Developer Portal)')}
              {field('eBay Client Secret', 'ebayClientSecret', 'Client Secret de la app', true)}
              {field('eBay Marketplace', 'ebayMarketplaceId', 'EBAY_ES o EBAY_US')}
              <TouchableOpacity onPress={() => void Linking.openURL('https://developer.ebay.com/my/keys')}>
                <Text style={styles.link}>Application Keys (eBay Developers) →</Text>
              </TouchableOpacity>
            </View>

            {/* GameUPC */}
            <View style={styles.subsection}>
              <View style={styles.subsectionHeader}>
                <Text style={styles.subsectionTitle}>GameUPC — respaldo de códigos de barras</Text>
                <View style={styles.badgeOptional}>
                  <Text style={styles.badgeOptionalText}>Opcional</Text>
                </View>
              </View>
              <Text style={styles.sectionHint}>
                Respaldo adicional para identificar códigos EAN/UPC desconocidos. Sin clave no se consulta.
              </Text>
              {field('GameUPC API Key', 'gameUpcApiKey', 'tu-api-key', true)}
              <TouchableOpacity onPress={() => void Linking.openURL(providerLinks.gameUpc)}>
                <Text style={styles.link}>Registrarse en GameUPC →</Text>
              </TouchableOpacity>
            </View>

            <TouchableOpacity
              style={[styles.btnPrimary, saving && styles.btnDisabled]}
              onPress={onSave}
              disabled={saving}
            >
              {saving ? (
                <ActivityIndicator color="#fff" size="small" />
              ) : (
                <>
                  <Ionicons name="save-outline" size={18} color="#fff" />
                  <Text style={styles.btnPrimaryText}>Guardar credenciales</Text>
                </>
              )}
            </TouchableOpacity>

            <ActionRow
              icon="document-text-outline"
              label="Documentación técnica: portadas y fuentes"
              hint="Referencia detallada de proveedores y prioridad de resolución"
              onPress={() => router.push('/documentacion-fuentes')}
              largeText={largeText}
            />
          </>
        ) : null}
      </View>

      {/* ── 6. Restablecer datos ────────────────────────────────────────────── */}
      <View style={styles.section}>
        <SectionHeader
          icon="warning-outline"
          title="Restablecer datos"
          subtitle="Acciones destructivas con confirmación"
          largeText={largeText}
        />
        <View style={styles.divider} />

        <ActionRow
          icon="folder-open-outline"
          label="Vaciar colección"
          hint="Borra todos los juegos guardados en este dispositivo"
          onPress={onEmptyCatalog}
          danger
          largeText={largeText}
        />
        <ActionRow
          icon="trash-outline"
          label="Borrar claves guardadas"
          hint="Elimina todas las credenciales API introducidas"
          onPress={onClear}
          danger
          largeText={largeText}
        />

        {devMode ? (
          <>
            <View style={styles.divider} />
            <ActionRow
              icon="pulse-outline"
              label="Ejecutar diagnóstico (Dev)"
              hint="Prueba IGDB, ScreenScraper, PriceCharting y eBay"
              onPress={onDiagnostic}
              loading={diagRunning || coverProbeRunning}
              largeText={largeText}
            />
            <ActionRow
              icon="images-outline"
              label="Probar portadas (Gears / Xbox 360) (Dev)"
              hint="SteamGridDB y ScreenScraper con tus credenciales guardadas"
              onPress={onCoverSourcesProbe}
              loading={coverProbeRunning || diagRunning}
              largeText={largeText}
            />
          </>
        ) : null}

        {devMode && diagLog.length > 0 ? (
          <View style={styles.logBox}>
            {diagLog.map((line, i) => (
              <Text key={i} style={styles.logLine} selectable>
                {line}
              </Text>
            ))}
          </View>
        ) : null}
      </View>

      {/* ── 7. Acerca de y legal ────────────────────────────────────────────── */}
      <View style={styles.section}>
        <SectionHeader
          icon="information-circle-outline"
          title="Acerca de CoverLens y privacidad"
          subtitle={`Versión ${appVersion}`}
          largeText={largeText}
        />
        <View style={styles.divider} />

        <View style={styles.coverPrefSection}>
          <Text style={[styles.coverPrefSectionHint, largeText && { fontSize: 13.5, lineHeight: 19 }]}>
            Tus juegos y claves se guardan solo en este dispositivo. Atribuciones de los servicios externos compatibles:
          </Text>
          <TouchableOpacity onPress={() => void Linking.openURL(ATTRIBUTIONS.igdb.url)}>
            <Text style={styles.attributionLine}>{ATTRIBUTIONS.igdb.text}</Text>
          </TouchableOpacity>
          <TouchableOpacity onPress={() => void Linking.openURL(ATTRIBUTIONS.steamGridDb.url)}>
            <Text style={styles.attributionLine}>{ATTRIBUTIONS.steamGridDb.text}</Text>
          </TouchableOpacity>
          <TouchableOpacity onPress={() => void Linking.openURL(ATTRIBUTIONS.screenScraper.url)}>
            <Text style={styles.attributionLine}>{ATTRIBUTIONS.screenScraper.text}</Text>
          </TouchableOpacity>
          <TouchableOpacity onPress={() => void Linking.openURL(ATTRIBUTIONS.gameUpc.url)}>
            <Text style={styles.attributionLine}>{ATTRIBUTIONS.gameUpc.text}</Text>
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() => void Linking.openURL(PRIVACY_POLICY_URL)}
            style={{ marginTop: 12 }}
          >
            <Text style={[styles.link, largeText && { fontSize: 14 }]}>Política de privacidad →</Text>
          </TouchableOpacity>
        </View>
      </View>
    </ScrollView>
  );
}

// ─── Estilos ──────────────────────────────────────────────────────────────────

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.colors.background },
  content: { paddingHorizontal: 16, paddingTop: 60, paddingBottom: 120 },
  screenTitle: {
    color: theme.colors.primary,
    fontSize: 24,
    fontWeight: '800',
    letterSpacing: 2,
    textTransform: 'uppercase',
    marginBottom: 20,
  },
  // Secciones
  section: {
    marginBottom: 20,
    borderWidth: 1,
    borderColor: '#1e1e1e',
    borderRadius: 16,
    backgroundColor: '#0d0d0d',
    overflow: 'hidden',
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    padding: 14,
  },
  sectionTitle: {
    color: theme.colors.textLight,
    fontWeight: '700',
    fontSize: 15.5,
    marginBottom: 2,
  },
  sectionSubtitle: {
    color: theme.colors.textDim,
    fontSize: 12.5,
    lineHeight: 17,
  },
  divider: {
    height: 1,
    backgroundColor: '#1e1e1e',
    marginHorizontal: 0,
  },
  // Sub-secciones dentro de APIs
  subsection: {
    padding: 14,
    borderBottomWidth: 1,
    borderBottomColor: '#1a1a1a',
  },
  subsectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 4,
  },
  subsectionTitle: {
    color: theme.colors.textLight,
    fontWeight: '600',
    fontSize: 14,
  },
  badge: {
    backgroundColor: 'rgba(0,127,255,0.15)',
    borderRadius: 6,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderWidth: 1,
    borderColor: 'rgba(0,127,255,0.3)',
  },
  badgeText: {
    color: theme.colors.primary,
    fontSize: 10,
    fontWeight: '700',
  },
  badgeRecommended: {
    backgroundColor: 'rgba(46,204,113,0.12)',
    borderRadius: 6,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderWidth: 1,
    borderColor: 'rgba(46,204,113,0.35)',
  },
  badgeRecommendedText: {
    color: '#2ecc71',
    fontSize: 10,
    fontWeight: '700',
  },
  badgeOptional: {
    backgroundColor: 'rgba(149,165,166,0.12)',
    borderRadius: 6,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderWidth: 1,
    borderColor: 'rgba(149,165,166,0.35)',
  },
  badgeOptionalText: {
    color: theme.colors.textDim,
    fontSize: 10,
    fontWeight: '700',
  },
  sectionHint: {
    color: theme.colors.textDim,
    fontSize: 12.5,
    marginBottom: 2,
    lineHeight: 18,
  },
  valueDisclaimerHint: {
    marginTop: 10,
    fontStyle: 'italic',
    lineHeight: 18,
  },
  // Filas de acción
  actionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 52,
    paddingHorizontal: 14,
    paddingVertical: 13,
    borderBottomWidth: 1,
    borderBottomColor: '#1a1a1a',
  },
  actionRowDanger: {
    borderBottomColor: 'rgba(231,76,60,0.1)',
  },
  actionRowLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    flex: 1,
  },
  actionLabel: {
    color: theme.colors.textLight,
    fontSize: 14.5,
    fontWeight: '600',
  },
  actionLabelDanger: { color: '#e74c3c' },
  actionHint: {
    color: theme.colors.textDim,
    fontSize: 12.5,
    marginTop: 2,
    lineHeight: 17,
  },
  // Formulario
  label: {
    color: theme.colors.textDim,
    marginBottom: 4,
    marginTop: 10,
    fontSize: 12,
    fontWeight: '600',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  input: {
    borderWidth: 1,
    borderColor: '#2a2a2a',
    borderRadius: 8,
    color: theme.colors.textLight,
    backgroundColor: '#111',
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
  },
  link: {
    marginTop: 10,
    color: theme.colors.primary,
    textDecorationLine: 'underline',
    fontSize: 12,
  },
  attributionLine: {
    marginTop: 8,
    color: theme.colors.textDim,
    fontSize: 12,
    textDecorationLine: 'underline',
  },
  // Botón guardar
  btnPrimary: {
    margin: 14,
    borderRadius: 10,
    paddingVertical: 13,
    backgroundColor: theme.colors.primary,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  btnPrimaryText: { color: '#fff', fontWeight: '700', fontSize: 15 },
  btnDisabled: { opacity: 0.5 },
  // Progreso reintento
  progressBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 10,
    backgroundColor: 'rgba(0,127,255,0.06)',
  },
  progressText: {
    color: theme.colors.textDim,
    fontSize: 12,
    flex: 1,
  },
  // Log diagnóstico
  guideToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minHeight: 48,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#1a1a1a',
  },
  apisMetadataToggle: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    minHeight: 52,
    paddingHorizontal: 14,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: '#1a1a1a',
  },
  guideToggleText: {
    color: theme.colors.primary,
    fontSize: 14.5,
    fontWeight: '600',
    flex: 1,
  },
  apisCollapseSubtitle: {
    color: theme.colors.textDim,
    fontSize: 12.5,
    marginTop: 4,
    lineHeight: 18,
  },
  guideBox: {
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#1a1a1a',
    backgroundColor: '#080808',
  },
  guideTitle: {
    color: theme.colors.textLight,
    fontSize: 13,
    fontWeight: '700',
    marginTop: 10,
    marginBottom: 4,
  },
  guideTitleFirst: { marginTop: 0 },
  guideBody: {
    color: theme.colors.textDim,
    fontSize: 12,
    lineHeight: 18,
  },
  logBox: {
    margin: 14,
    marginTop: 10,
    backgroundColor: '#050505',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#1e3a5f',
    padding: 12,
  },
  logLine: {
    color: '#7fc4e8',
    fontSize: 11,
    fontFamily: 'monospace',
    lineHeight: 18,
  },
  coverPrefSection: {
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#1a1a1a',
    backgroundColor: '#080808',
  },
  prefRowBlock: {
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#1a1a1a',
  },
  segmentedRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 10,
  },
  segmentBtn: {
    flex: 1,
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#2a2a2a',
    backgroundColor: '#111',
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  segmentBtnActive: {
    borderColor: theme.colors.primary,
    backgroundColor: 'rgba(0,127,255,0.16)',
  },
  segmentBtnText: {
    color: theme.colors.textDim,
    fontSize: 13.5,
    fontWeight: '600',
  },
  segmentBtnTextActive: {
    color: theme.colors.primary,
    fontWeight: '700',
  },
  collapsibleHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    minHeight: 44,
    paddingVertical: 4,
  },
  coverPrefSectionTitle: {
    color: theme.colors.textLight,
    fontWeight: '700',
    fontSize: 14,
  },
  coverPrefSectionHint: {
    color: theme.colors.textDim,
    fontSize: 12.5,
    lineHeight: 18,
    marginBottom: 10,
  },
  coverPrefRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 48,
    paddingVertical: 8,
    borderTopWidth: 1,
    borderTopColor: '#151515',
  },
  coverPrefLabel: {
    color: theme.colors.textLight,
    fontSize: 13.5,
    fontWeight: '600',
  },
  largeTextRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  largeTextHint: {
    color: theme.colors.textDim,
    fontSize: 12.5,
    marginTop: 2,
    lineHeight: 17,
  },
  coverPrefControls: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
});
