# ZuuPanel (iOS)

Zuulab yönetim panelinin (dashboard.zuulab.com) iOS uygulaması. Expo SDK 58 / React Native.

## Nasıl çalışır
1. **Google ile giriş** (native, `@react-native-google-signin`) -> Firebase kimliği -> sunucuda `/api/auth/me` ile rol kontrolü. Yalnızca ADMIN / SUPER_ADMIN girebilir.
2. Panel, WebView içinde açılır. Uygulama, cihazdaki Firebase kimliğiyle sayfa içinde `/api/auth/sync` çağırır; sitenin oturum çerezi böylece WebView'e kurulur (web ile aynı oturum modeli, siteye dokunulmadı).
3. Uygulamaya her dönüşte çerez yenilenir; 2 dakikadan uzun arka planda kalırsa Face ID/şifre ile kilit açılır.
4. `/api/...` dosyaları (kargo etiketi, fatura, dışa aktarım) iOS paylaşım menüsüne gider. Dış bağlantılar (kargo takip, tel:, mailto:) uygulama dışında açılır.

## Kurulum
```
npm install
cp .env.example .env   # Google client id'lerini doldur
npx expo start --dev-client
```
Google girişi native modül kullandığı için Expo Go'da çalışmaz; development build gerekir.

## iOS build (Mac gerekmez)
```
npm i -g eas-cli && eas login
eas init
eas build --profile development --platform ios   # test cihazına
eas build --profile production --platform ios    # TestFlight / App Store
eas submit --platform ios
```
Gerekenler: Apple Developer hesabı (99 $/yıl), Firebase'de bundle id `com.zuulab.panel` olan iOS uygulaması, `.env` içindeki iki Google client id.

## Sonraki adımlar
- Anlık bildirim: kod hazır (uygulama token kaydeder, sunucu `/api/admin/devices` + `notifyNewOrder`). Çalışması için `eas init` ile proje id alınmalı, sunucu deploy edilmeli, Apple Developer hesabında push yetkisi (EAS otomatik kurar).
- Uygulama adı / ikon: `app.config.ts` ve `assets/`.
