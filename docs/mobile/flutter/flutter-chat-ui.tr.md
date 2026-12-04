# flutter_chat_ui ile Sohbet Ekranları

[🇬🇧 English](flutter-chat-ui.md) | 🇹🇷 Türkçe

Uygulamalar backend'den bağımsız bir sohbet arayüzü (mesaj listesi, composer, animasyonlar, en alta kaydırma) için
[`flutter_chat_ui`](https://pub.dev/packages/flutter_chat_ui) **2.x** +
[`flutter_chat_core`](https://pub.dev/packages/flutter_chat_core) kullanır. Saf Flutter'dır: her platformda çalışır.

**Yalnızca UI'dır**: saklama, senkronizasyon ve realtime (Firebase, Supabase, websocket…) uygulamanın işidir.

## material_ui
2.12.0'dan beri package `flutter/material` yerine doğrudan `package:material_ui` import eder; bu yüzden material_ui
üzerine kurulu uygulamalara wrapper olmadan uyar ve `ChatTheme.fromThemeData` uygulamanın `ThemeData`'sını kabul eder.

## Adımlar

### 1. Dependency ekleme
```bash
flutter pub add flutter_chat_ui flutter_chat_core
```
Ağdan gelen görseller (avatarlar, görsel mesajları) ana Android manifest'inde `INTERNET` permission'ını ve iki macOS
entitlements dosyasında da `com.apple.security.network.client` anahtarını gerektirir.

### 2. Controller ve modeller
```dart
import 'package:flutter_chat_core/flutter_chat_core.dart';
import 'package:flutter_chat_ui/flutter_chat_ui.dart';

final controller = InMemoryChatController(messages: initialMessages);   // dispose() it

controller.insertMessage(
  Message.text(
    id: Ids.uuidV7(),            // must be unique — duplicates throw in debug (see uuid.md)
    authorId: 'me',
    text: 'Hello',
    createdAt: DateTime.now().toUtc(),
  ),
);
controller.updateMessage(oldMessage, newMessage);   // e.g. status, seenAt, edited text
controller.removeMessage(message);
controller.setMessages(messages);                   // replace all (e.g. after loading)
```
Mesaj id'leri ortak id yardımcısından gelir ([uuid ile ID Üretme](uuid.tr.md)).

Mesaj tipleri: `Message.text`, `.image(source:)`, `.file(source:, name:)`, `.video`, `.audio`, `.system`, `.custom`.
İletim durumu `sentAt` / `deliveredAt` / `seenAt` / `failedAt` alanlarından ya da `status:`'tan gelir.

Bir veritabanı veya stream ile beslemek için `ChatController` kendiniz implement edilir (örneğin Drift,
[Drift ile SQL Veritabanı](drift.tr.md)).

### 3. Ekran
```dart
Scaffold(
  appBar: AppBar(title: const Text('Chat')),
  body: Chat(                                     // needs bounded height (Scaffold body is fine)
    currentUserId: 'me',
    chatController: controller,
    resolveUser: (id) async => User(id: id, name: names[id], imageSource: avatars[id]),  // cached
    onMessageSend: (text) => controller.insertMessage(/* … */),                           // text is trimmed
    theme: ChatTheme.fromThemeData(Theme.of(context)),                                     // light + dark
    timeFormat: DateFormat.Hm(Localizations.localeOf(context).toString()),
    builders: Builders(/* see below */),
  ),
)
```

### 4. Gerekecek builder'lar
```dart
Builders(
  // Built-in strings are English-only → localized composer and empty state:
  composerBuilder: (context) => Composer(
    hintText: l10n.chatHint,
    topWidget: isTyping ? const IsTypingIndicator() : null,   // typing state is yours
  ),
  emptyChatListBuilder: (context) => EmptyChatList(text: l10n.chatEmpty),

  // Only text has a default renderer. Without this, image messages assert
  // (or add the flyer_chat_image_message package):
  imageMessageBuilder: (context, message, index, {required isSentByMe, groupStatus}) =>
      ClipRRect(borderRadius: BorderRadius.circular(12), child: Image.network(message.source, width: 240)),

  // Wrap every message, e.g. to show the quoted message of a reply:
  chatMessageBuilder: (context, message, index, animation, child, {isRemoved, required isSentByMe, groupStatus}) =>
      ChatMessage(
        message: message,
        index: index,
        animation: animation,
        isRemoved: isRemoved,
        groupStatus: groupStatus,
        topWidget: replyQuoteFor(message),        // replyToMessageId is stored but not drawn
        child: child,
      ),
)
```
Ekler: ek butonunu göstermek için `onAttachmentTap:` verilir, ardından image_picker ile seçilir
([image_picker ile Görsel Seçme](image-picker.tr.md)) ve bir `Message.image` eklenir.

### 5. Örnek ekran
Örneğin bir `ChatDemoPage` (`lib/chat/chat_demo_page.dart`): görsel mesajı gönderen, yazıyor göstergesini çıkaran,
kullanıcının mesajını alıntılayarak yanıt veren ve kullanıcının mesajını "görüldü" olarak işaretleyen bir bot. Bir
widget testiyle kapsanır.

## v1 → v2
| v1 | v2 |
|---|---|
| `messages: List<types.Message>` | `chatController` |
| `user: types.User` | `currentUserId` + `resolveUser` |
| `onSendPressed(PartialText)` | `onMessageSend(String)` |
| `author: User`, `createdAt: int` ms | `authorId`, `createdAt: DateTime` |
| `DefaultChatTheme`, `ChatL10n` | `ChatTheme`, builder'lar |

## Notlar
- Sayfalama: `chatAnimatedListBuilder` içinde `ChatAnimatedList(onEndReached: loadOlder)`.
- Zamanlar UTC olarak saklanır; `timeFormat` onları yerel saatle biçimlendirir.
- Widget testleri: yazıyor göstergesi sonsuza kadar animasyon yapar → `pumpAndSettle()` değil `pump(duration)`
  kullanılır.
