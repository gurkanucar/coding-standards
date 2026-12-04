# flutter_form_builder ile Formlar

[🇬🇧 English](form-builder.md) | 🇹🇷 Türkçe

Uygulamalar formları iki package ile kurar:

- [`flutter_form_builder`](https://pub.dev/packages/flutter_form_builder) **11.x**: `FormBuilder` + hazır alanlar;
  tüm değerleri tek çağrıyla bir `Map`'te toplar.
- [`form_builder_validators`](https://pub.dev/packages/form_builder_validators) **11.x**: çevrilmiş hata mesajlarıyla
  (Türkçe dahil) yeniden kullanılabilir validator'lar.

Saf Dart/Flutter'dır, tüm platformlarda çalışır.

> ⚠️ **`flutter_form_builder` 11, [`material_ui`](https://pub.dev/packages/material_ui) üzerine kuruludur.**
> İçindeki `TextField`, `Material`, `Theme`, `package:flutter/material.dart`'takilerden **farklı sınıflardır**.
> `flutter/material` tabanlı bir `MaterialApp` içinde v11 alanı **`No Material widget found`** hatası fırlatır
> (widget testiyle doğrulandı). `material_ui`'a geçmiş uygulamalar
> ([go_router ile Navigasyon](go-router.tr.md#material_ui-geçişi)) 11.x kullanır.
> Hâlâ `flutter/material.dart` kullanan uygulamalar `flutter_form_builder: ^10.3.0+2` sürümüne sabitlenmelidir.

## Adımlar

### 1. Dependency'leri ekle
```bash
flutter pub add "flutter_form_builder:^11.0.0" form_builder_validators
```
PowerShell'de tırnaklar korunur; yoksa `^` kaybolur ve sürüm birebir sabitlenir.

`pubspec.yaml`:
```yaml
dependencies:
  # 11.x uses package:material_ui — the app is migrated to material_ui, so this is fine.
  flutter_form_builder: ^11.0.0
  form_builder_validators: ^11.3.0
```

### 2. Çevrilmiş validator mesajları — `lib/l10n/app_localization_delegates.dart`
Delegate listesi tek bir yerde, `main.dart` ve tüm widget testlerinin kullandığı
`lib/l10n/app_localization_delegates.dart` dosyasında tutulur:
```dart
import 'package:form_builder_validators/form_builder_validators.dart';
import 'package:material_ui/material_ui.dart';

final List<LocalizationsDelegate<dynamic>> appLocalizationDelegates = [
  AppLocalizations.delegate,
  ...GlobalMaterialLocalizations.delegates,   // material_ui: Widgets + Material + Cupertino
  FormBuilderLocalizations.delegate,          // translated validator error messages
];

// main.dart
MaterialApp.router(
  localizationsDelegates: appLocalizationDelegates,
  supportedLocales: AppLocalizations.supportedLocales,   // en + tr — both supported by the validators
)
```
Delegate olmadan her hata İngilizce çıkar. Delegate ile: `required()` → "This field cannot be empty." /
"Bu alan boş olamaz.". Uygulamanın dil kurulumu [Çoklu Dil Desteği (Localization)](localization.tr.md) dokümanında anlatılır.

### 3. Formu kur — `lib/forms/sign_up_form_page.dart`
`DateFormat`, `package:intl/intl.dart`'tan gelir.
```dart
final _formKey = GlobalKey<FormBuilderState>();

FormBuilder(
  key: _formKey,
  // ⚠️ Not ListView: it builds children lazily. Fields that were never on screen aren't registered,
  // so saveAndValidate() skips them, patchValue() ignores them and form.value lacks them.
  child: SingleChildScrollView(
    child: Column(
      children: [
        FormBuilderTextField(
          name: SignUpFields.email,                       // key in the value map
          decoration: InputDecoration(labelText: l10n.formEmail),
          keyboardType: TextInputType.emailAddress,
          textInputAction: TextInputAction.next,
          autofillHints: const [AutofillHints.email],
          validator: FormBuilderValidators.compose([
            FormBuilderValidators.required(),
            FormBuilderValidators.email(),
          ]),
        ),
        FormBuilderTextField(
          name: SignUpFields.password,
          obscureText: true,
          validator: FormBuilderValidators.compose([
            FormBuilderValidators.required(),
            FormBuilderValidators.minLength(8),
          ]),
        ),
        FormBuilderTextField(
          name: SignUpFields.confirmPassword,
          obscureText: true,
          validator: FormBuilderValidators.compose([
            FormBuilderValidators.required(),
            // cross-field validation
            (value) => value == _formKey.currentState?.fields[SignUpFields.password]?.value
                ? null
                : l10n.formPasswordsDoNotMatch,
          ]),
        ),
        FormBuilderDateTimePicker(
          name: SignUpFields.birthDate,
          inputType: InputType.date,
          format: DateFormat.yMMMd(Localizations.localeOf(context).toLanguageTag()),
          firstDate: DateTime(1900),
          lastDate: DateTime.now(),
        ),
        FormBuilderDropdown<String>(
          name: SignUpFields.role,
          initialValue: 'user',
          items: [
            for (final role in ['admin', 'user', 'guest'])
              DropdownMenuItem(value: role, child: Text(l10n.userRole(role))),
          ],
        ),
        FormBuilderCheckbox(
          name: SignUpFields.acceptTerms,
          initialValue: false,
          title: Text(l10n.formAcceptTerms),
          validator: (value) => value == true ? null : l10n.formTermsRequired,
        ),
      ],
    ),
  ),
)
```
Diğer alanlar: `FormBuilderSwitch`, `FormBuilderRadioGroup`, `FormBuilderSlider`, `FormBuilderRangeSlider`,
`FormBuilderChoiceChips`, `FormBuilderFilterChips`, `FormBuilderCheckboxGroup`, `FormBuilderDateRangePicker`,
özel `FormBuilderField`.

### 4. Gönderme / sıfırlama
```dart
void _submit() {
  final form = _formKey.currentState!;
  if (!form.saveAndValidate()) {           // saves all fields, validates, focuses first invalid field
    ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(l10n.formInvalid)));
    return;
  }
  final data = SignUpData.fromFormValue(form.value);   // Map<String, dynamic> → typed model
  // send data to the API...
}

_formKey.currentState?.reset();                          // back to initial values
_formKey.currentState?.patchValue({'email': 'a@b.c'});   // set values programmatically
_formKey.currentState?.fields['email']?.invalidate('Email already taken');  // server-side error
```
- `value`: kaydedilmiş değerler (`save`/`saveAndValidate` sonrası).
- `instantValue`: kaydetmeden anlık değerler.

### 5. Tipli sonuç — `lib/forms/sign_up_data.dart`
```dart
abstract final class SignUpFields {
  static const name = 'name';
  static const email = 'email';
  static const password = 'password';
  static const confirmPassword = 'confirmPassword';
  static const birthDate = 'birthDate';
  static const role = 'role';
  static const acceptTerms = 'acceptTerms';
}

class SignUpData extends Equatable {
  const SignUpData({
    required this.name,
    required this.email,
    required this.password,
    required this.role,
    required this.acceptedTerms,
    this.birthDate,
  });

  factory SignUpData.fromFormValue(Map<String, dynamic> value) => SignUpData(
        name: (value[SignUpFields.name] as String).trim(),
        email: (value[SignUpFields.email] as String).trim(),
        password: value[SignUpFields.password] as String,
        role: value[SignUpFields.role] as String,
        acceptedTerms: value[SignUpFields.acceptTerms] as bool? ?? false,
        birthDate: value[SignUpFields.birthDate] as DateTime?,
      );

  final String name;
  final String email;
  final String password;
  final String role;
  final bool acceptedTerms;
  final DateTime? birthDate;

  @override
  List<Object?> get props => [name, email, password, role, acceptedTerms, birthDate];

  @override
  bool get stringify => false;   // never print the password in logs
}
```
- Alan adları **tek** bir yerde (`SignUpFields`) tutulur. `name:` içindeki bir yazım hatası sessizce yeni bir key oluşturur.
- Ham `Map` uygulama içinde dolaştırılmaz; doğrulamadan hemen sonra bir modele dönüştürülür.
- Equatable: bkz. [equatable ile Değer Eşitliği](equatable.tr.md). `EquatableConfig.stringify` debug'da `true`'dur;
  bu yüzden gizli bilgi taşıyan sınıflar `stringify => false` ile override edilmelidir.

## Diğer alan tipleri — `lib/forms/form_fields_page.dart`
Bir alan vitrini sayfası (örneğin `FormFieldsPage`) tüm hazır alanları ve ek olarak özel, koşullu ve dinamik alanları
gösterir. Aşağıdaki örnekler `SignUpFields` ile aynı kalıpta bir `FieldNames` sabit sınıfı kullanır.

| Alan | `form.value` içindeki değer | Örnek |
|---|---|---|
| `FormBuilderTextField` | `String?` (veya `valueTransformer` ile herhangi bir tip) | isim, notlar (`maxLines`, `maxLength`), yaş → `int?` |
| `FormBuilderDateTimePicker(inputType: InputType.time)` | `DateTime?` | toplantı saati |
| `FormBuilderDateTimePicker(inputType: InputType.both)` | `DateTime?` | randevu |
| `FormBuilderDateRangePicker` | `DateTimeRange?` | seyahat tarihleri |
| `FormBuilderSlider` | `double` | ses seviyesi 0–100 |
| `FormBuilderRangeSlider` | `RangeValues` | fiyat aralığı |
| `FormBuilderSwitch` | `bool` | bülten |
| `FormBuilderCheckbox` | `bool` | koşulları kabul |
| `FormBuilderRadioGroup<T>` | `T?` | iletişim yöntemi |
| `FormBuilderCheckboxGroup<T>` | `List<T>?` | ilgi alanları |
| `FormBuilderChoiceChips<T>` | `T?` (tekli) | tişört bedeni |
| `FormBuilderFilterChips<T>` | `List<T>?` (çoklu) | pizza malzemeleri |
| `FormBuilderDropdown<T>` | `T?` | rol (kayıt formu) |
| `FormBuilderField<T>` (özel) | `T?` | yıldız puanı, renk |

### Tarih, saat ve aralık
```dart
FormBuilderDateTimePicker(
  name: FieldNames.meetingTime,
  inputType: InputType.time,                       // date | time | both
  format: DateFormat.jm(locale),                   // "9:30 AM" / "09:30"
  validator: FormBuilderValidators.required(),
),
FormBuilderDateRangePicker(
  name: FieldNames.tripDates,
  firstDate: DateUtils.dateOnly(DateTime.now()),
  lastDate: DateTime.now().add(const Duration(days: 365)),
  format: DateFormat.yMMMd(locale),
),
```

### Slider'lar ve sayılar
```dart
FormBuilderSlider(
  name: FieldNames.volume,
  min: 0, max: 100, divisions: 20, initialValue: 40,
  displayValues: DisplayValues.current,            // all | current | minMax | none
),
FormBuilderRangeSlider(
  name: FieldNames.priceRange,
  min: 0, max: 10000, divisions: 20,
  initialValue: const RangeValues(1000, 5000),
),
FormBuilderTextField(
  name: FieldNames.age,
  keyboardType: TextInputType.number,
  valueTransformer: (value) => int.tryParse(value ?? ''),     // form.value['age'] is int?
  validator: FormBuilderValidators.compose([
    FormBuilderValidators.integer(checkNullOrEmpty: false),   // optional field
    FormBuilderValidators.min(18, checkNullOrEmpty: false),
    FormBuilderValidators.max(120, checkNullOrEmpty: false),
  ]),
),
```

### Seçimler
```dart
FormBuilderRadioGroup<String>(
  name: FieldNames.contact,
  validator: FormBuilderValidators.required(),
  options: [
    FormBuilderFieldOption(value: 'email', child: Text(l10n.formEmail)),
    FormBuilderFieldOption(value: 'phone', child: Text(l10n.fieldsContactPhone)),
  ],
),
FormBuilderCheckboxGroup<String>(
  name: FieldNames.interests,
  validator: FormBuilderValidators.minLength(1),   // at least one checked
  options: const [FormBuilderFieldOption(value: 'flutter', child: Text('Flutter'))],
),
FormBuilderChoiceChips<String>(
  name: FieldNames.size,
  spacing: 8,
  options: const [FormBuilderChipOption(value: 'S'), FormBuilderChipOption(value: 'M')],   // label = value
),
FormBuilderFilterChips<String>(
  name: FieldNames.toppings,
  options: [FormBuilderChipOption(value: 'cheese', child: Text(l10n.fieldsToppingCheese))],
),
```
Yerleşim: `orientation: OptionsOrientation.horizontal | vertical | wrap | auto`.

### Özel alan — herhangi bir widget
```dart
FormBuilderField<int>(
  name: FieldNames.rating,
  validator: FormBuilderValidators.required(),
  builder: (field) => InputDecorator(
    decoration: InputDecoration(labelText: l10n.fieldsRating, errorText: field.errorText, border: InputBorder.none),
    child: Row(children: [
      for (var star = 1; star <= 5; star++)
        IconButton(
          icon: Icon(star <= (field.value ?? 0) ? Icons.star : Icons.star_border),
          onPressed: () => field.didChange(star),   // set value
        ),
    ]),
  ),
)
```
Renk seçici (`FormBuilderField<Color>`), imza alanı, dosya seçici, harita… için de aynı kalıp kullanılır.

### Koşullu alan
```dart
FormBuilderRadioGroup<String>(
  name: FieldNames.contact,
  onChanged: (value) => setState(() => _contact = value),
  ...
),
if (_contact == 'phone')
  FormBuilderTextField(
    name: FieldNames.phone,
    validator: FormBuilderValidators.compose([
      FormBuilderValidators.required(),
      FormBuilderValidators.phoneNumber(),
    ]),
  ),
```
Gizli alanlar doğrulanmaz. `FormBuilder(clearValueOnUnregister: true)` ile alan kaldırıldığında değeri de
`form.value`'dan silinir.

### Dinamik alanlar (ekleme / çıkarma)
```dart
final _guestIds = <int>[];
int _nextGuestId = 1;

for (final (index, id) in _guestIds.indexed)
  FormBuilderTextField(
    key: ValueKey(id),                              // stable identity when others are removed
    name: FieldNames.guest(id),                     // 'guest_1', 'guest_2', ...
    decoration: InputDecoration(
      labelText: l10n.fieldsGuestName(index + 1),
      suffixIcon: IconButton(
        icon: const Icon(Icons.remove_circle_outline),
        onPressed: () => setState(() => _guestIds.remove(id)),
      ),
    ),
  ),
TextButton(onPressed: () => setState(() => _guestIds.add(_nextGuestId++)), child: Text(l10n.fieldsAddGuest)),
```
`name` ve `key` için liste index'i değil, artan bir id kullanılır.

### Programatik doldurma (mevcut bir kaydı düzenleme)
```dart
_formKey.currentState?.patchValue({
  FieldNames.meetingTime: DateTime(2026, 1, 1, 9, 30),
  FieldNames.priceRange: const RangeValues(2000, 8000),
  FieldNames.interests: ['flutter', 'dart'],
  FieldNames.rating: 4,
  FieldNames.color: Colors.green,
});
```

### Testler — `test/form_fields_test.dart`
Boş gönderim hataları, `patchValue` + gönderim sonucu, koşullu telefon alanı ve misafir ekleme/çıkarma test edilir.

### Daha fazla alan
[`form_builder_extra_fields`](https://pub.dev/packages/form_builder_extra_fields) (13.x, `material_ui` tabanlı):
typeahead/autocomplete, aranabilir dropdown, renk seçici, imza alanı, puan çubuğu, touch spin, cupertino picker'lar.
Kendi dependency'leri (`flutter_typeahead`, `dropdown_search`, `flutter_colorpicker`, `signature`,
`flutter_rating_bar`) hâlâ `package:flutter/material.dart` kullanıyor olabilir. Her alan, güvenilmeden önce uygulamada
test edilir ("No Material widget found" hatası o dependency'nin geçiş yapmadığını gösterir). Ayrıca:
[`form_builder_image_picker`](https://pub.dev/packages/form_builder_image_picker),
[`form_builder_file_picker`](https://pub.dev/packages/form_builder_file_picker),
[`form_builder_phone_field`](https://pub.dev/packages/form_builder_phone_field).

## Validator özeti (`FormBuilderValidators.`)

| Grup | Validator'lar |
|---|---|
| Temel | `required()`, `compose([...])`, `aggregate([...])` (tüm hatalar), `conditional(...)`, `equal(v)`, `notEqual(v)`, `or([...])`, `skipWhen(...)`, `transform(...)` |
| Metin | `minLength(n)`, `maxLength(n)`, `match(RegExp(...))`, `alphabetical()`, `uppercase()`, `startsWith(s)`, `contains(s)`, `singleLine()` |
| Sayı | `numeric()`, `integer()`, `min(n)`, `max(n)`, `between(a, b)`, `positiveNumber()` |
| Ağ | `email()`, `url()`, `ip()`, `phoneNumber()`, `portNumber()` |
| Kimlik | `password()`, `username()`, `zipCode()`, `firstName()`, `lastName()` |
| Tarih | `dateFuture()`, `datePast()`, `dateRange(...)` |
| Finans | `creditCard()`, `iban()`, `bic()` |

- Her validator mesajı değiştirmek için `errorText:` kabul eder.
- v11: validator'lar varsayılan olarak null/boş değerde hata verir. Opsiyonel alanlar için `checkNullOrEmpty: false`
  verilir (ör. opsiyonel bir `url()`).
- v11: `match()` `String` değil `RegExp` alır; `dateString()` → `date()`.
- Düz `TextFormField` ile de çalışır; `flutter_form_builder` zorunlu değildir.

## Klavye yönetimi
Form sayfaları `KeyboardDismissOnTap` ve `KeyboardVisibilityBuilder` kullanır; bkz. [Klavye Görünürlüğü](keyboard-visibility.tr.md).
Ayrıca sonuncusu (`done`) hariç her alana `textInputAction: TextInputAction.next`, şifre yöneticilerinin çalışması için de
isim/e-posta/şifre alanlarına `autofillHints` verilir.

## Testler — `test/form_test.dart`
```dart
Widget wrap(Widget child, {Locale locale = const Locale('en')}) => MaterialApp(
      locale: locale,
      localizationsDelegates: appLocalizationDelegates,
      supportedLocales: AppLocalizations.supportedLocales,
      home: child,
    );

testWidgets('empty submit shows Turkish validator errors', (tester) async {
  await tester.pumpWidget(wrap(const SignUpFormPage(), locale: const Locale('tr')));
  await tester.tap(find.text('Gönder'));
  await tester.pumpAndSettle();
  expect(find.text('Bu alan boş olamaz.'), findsWidgets);
});
```
Test edilecekler: İngilizce + Türkçe zorunlu alan hataları, geçerli gönderim dialog'u, şifre uyuşmazlığı, klavye ipucu,
`SignUpData` eşitliği ve şifrenin `toString` içinde olmaması.
- Uzun formlar test ekranından (800×600) daha uzundur. Alttaki widget'lara dokunmadan önce
  `tester.scrollUntilVisible(...)` ve ardından `tester.ensureVisible(...)` çağrılır; yoksa dokunuş ıskalar.
- Metin alanları label ile bulunur: `find.widgetWithText(TextField, 'Email')`.

## Sorun giderme
| Sorun | Çözüm |
|---|---|
| Bir `FormBuilder*` alanından `No Material widget found` | `flutter/material` uygulamasında 11.x → uygulamayı `material_ui`'a geçir ([go_router ile Navigasyon](go-router.tr.md#material_ui-geçişi)) veya `^10.3.0+2`'ye sabitle |
| `No MaterialLocalizations found` | `AppLocalizations.localizationsDelegates` kullanılıyor → `appLocalizationDelegates` (material_ui delegate'leri) kullan |
| Hata mesajları hep İngilizce | `localizationsDelegates`'e `FormBuilderLocalizations.delegate` ekle |
| `form.value` boş | `validate()` çağrılmış → `saveAndValidate()` kullan veya `instantValue` oku |
| Opsiyonel alan "boş olamaz" gösteriyor | v11 validator'ları null/boş kontrol eder → `checkNullOrEmpty: false` |
| `match('pattern')` derlenmiyor | v11 `match(RegExp('pattern'))` ister |
| Değer map'te yok | `name:` içinde yazım hatası → sabit kullan |
| Ekranın altındaki zorunlu alan doğrulanmıyor / `patchValue` onu yok sayıyor / `form.value`'da yok | Alanlar lazy bir `ListView` içinde ve hiç build edilmemiş → `SingleChildScrollView` + `Column` kullan |
