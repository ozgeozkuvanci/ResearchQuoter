// The app's words in English and Turkish. The code is written with the Turkish words (the app was
// Turkish first); t() gives them in the chosen language. "{name}" parts are filled in from values.
// The choice is kept per computer in settings.json (language) and English is the default.

export type Language = "en" | "tr";

export const defaultLanguage: Language = "en";

export function isLanguage(value: unknown): value is Language {
  return value === "en" || value === "tr";
}

let current: Language = defaultLanguage;

// Called once per page render (see language.tsx) before anything shows text.
export function setLanguage(language: Language): void {
  current = language;
}

export function currentLanguage(): Language {
  return current;
}

export function t(turkish: string, values?: Record<string, string | number>): string {
  return translate(current, turkish, values);
}

export function translate(language: Language, turkish: string, values?: Record<string, string | number>): string {
  const text = language === "tr" ? turkish : english[turkish] ?? turkish;
  return values === undefined ? text : text.replace(/\{(\w+)\}/g, (whole, name: string) => name in values ? String(values[name]) : whole);
}

// The locale for dates and numbers.
export function locale(language: Language = current): string {
  return language === "tr" ? "tr-TR" : "en-GB";
}

const english: Record<string, string> = {
  // Project screen and top bar
  "Başlamak için bir proje oluşturun. Her projenin kendi bölümleri, PDF kaynakları ve kaynakçası olur.": "Create a project to begin. Each project has its own sections, PDF sources and bibliography.",
  "Proje adı": "Project name",
  "Proje adı (ör. Tez)": "Project name (e.g. Thesis)",
  "Proje oluştur": "Create project",
  "Başka bilgisayardan bir proje dosyası mı getirdiniz?": "Brought a project file from another computer?",
  "Aktif proje": "Active project",
  "Yeni proje adı": "New project name",
  "Oluştur": "Create",
  "Vazgeç": "Cancel",
  "+ Yeni proje": "+ New project",
  "PDF'i tam ekran okuyup yanına not alın": "Read the PDF full screen and take notes beside it",
  "📖 Okuma ve notlar": "📖 Reading and notes",
  "Dışa aktar": "Export",
  "⚙ Ayarlar": "⚙ Settings",
  "Bölümler": "Sections",
  "Yeni bölüm": "New section",
  "Bölüm {n}": "Section {n}",
  "Başlıksız bölüm": "Untitled section",
  "Bölümü sil": "Delete section",
  "\"{title}\" silinsin mi? İçindeki yazılar da silinir.": "Delete \"{title}\"? The writing in it is deleted too.",
  "Kaynaklar": "Sources",
  "PDF ekle": "Add PDF",
  "Henüz PDF yok. + ile ekleyin.": "No PDFs yet. Add one with +.",
  "1 alıntı": "1 quote",
  "{n} alıntı": "{n} quotes",
  "1 not": "1 note",
  "{n} not": "{n} notes",
  "\"{name}\" projesi açıldı.": "Project \"{name}\" opened.",
  "PDF eklendi. Metni seçip sağ tıklayarak paraphrase yapabilirsiniz.": "PDF added. Select text and right-click to paraphrase it.",
  "Metin, sayfa numaralı referansıyla bölüme eklendi.": "The text was added to the section with its page-numbered reference.",
  "Alıntı işareti silindi, PDF bağlantısı da kaldırıldı.": "Quote marker deleted; its PDF link was removed too.",
  "{n} alıntı işareti silindi, PDF bağlantıları da kaldırıldı.": "{n} quote markers deleted; their PDF links were removed too.",
  "\"{name}\" eklenemedi. PNG, JPEG, GIF ya da WebP biçiminde ve 20 MB'tan küçük olmalı.": "\"{name}\" could not be added. It must be PNG, JPEG, GIF or WebP and smaller than 20 MB.",
  "İşlem tamamlanamadı.": "Something went wrong.",

  // Writing area
  "Bölüm başlığı": "Section title",
  "Kaydedildi": "Saved",
  "Kaydediliyor…": "Saving…",
  "Değişiklikler kaydedilecek…": "Changes will be saved…",
  "Yazı boyutu": "Text size",
  "Yazıyı küçült (Ctrl −)": "Smaller text (Ctrl −)",
  "Normal boyuta dön (Ctrl 0)": "Back to normal size (Ctrl 0)",
  "Yazıyı büyüt (Ctrl +)": "Larger text (Ctrl +)",
  "PDF'lerden alınan alıntı ve paraphrase'lerin listesi (vurgulardan ayrı)": "List of quotes and paraphrases taken from PDFs (separate from highlights)",
  "❞ Referanslar": "❞ References",
  "Referanslar": "References",
  "Henüz referans yok. PDF'te bir yeri seçip sağ tıklayın, \"Paraphrase\" ya da \"Alıntı olarak ekle\"yi seçin.": "No references yet. Select a passage in a PDF, right-click and choose \"Paraphrase\" or \"Add as quote\".",
  "Yazıda ve PDF'te göster": "Show in the writing and the PDF",
  "Paraphrase": "Paraphrase",
  "Alıntı": "Quote",
  "s.": "p.",
  "Vurgular listesi. Yazıda bir yeri seçip sağ tıklayarak vurgulayabilirsiniz.": "List of highlights. Select text in your writing and right-click to highlight it.",
  "🖍 Vurgular": "🖍 Highlights",
  "Vurgular": "Highlights",
  "Henüz vurgu yok. Yazıda bir yeri seçip sağ tıklayın ve bir renk seçin.": "No highlights yet. Select text in your writing, right-click and pick a colour.",
  "Yazıda göster": "Show in the writing",
  "Vurguyu kaldır": "Remove highlight",
  "Renkler hafifçe aksın": "Let the colours gently flow",
  "Resim ekle (resmi yazının içine sürükleyip bırakabilir ya da yapıştırabilirsiniz)": "Add a picture (you can also drag a picture into the text or paste it)",
  "🖼 Resim ekle": "🖼 Add picture",
  "Bu bölümdeki referanslar": "References in this section",
  "Kaynakça (APA 7)": "Bibliography (APA 7)",
  "Vurgula: önce şekil, sonra renk": "Highlight: pick a shape, then a colour",
  "{color} ile vurgula": "Highlight with {color}",
  "Vurgu {n}: şeklini ya da rengini değiştir": "Highlight {n}: change its shape or colour",
  "Rengi {color} yap": "Make it {color}",
  "Kopyala": "Copy",
  "PDF okuyucu": "PDF reader",
  "Kapat": "Close",
  "{title}, sayfa {page}": "{title}, page {page}",
  "Neden aldım:": "Why I took it:",
  "Bir PDF seçin ya da soldan + ile ekleyin.": "Choose a PDF, or add one with + on the left.",
  "Sürükleyerek PDF alanını genişletin": "Drag to make the PDF area wider",
  "Bölüm metni": "Section text",
  "Yazmaya başlayın. PDF'te bir metni seçip sağ tıklayarak paraphrase'ini buraya ekleyebilirsiniz.": "Start writing. Select text in a PDF and right-click to add its paraphrase here.",
  "Resim": "Picture",
  "Resim açıklaması yazın": "Write a caption",
  "Resmi kaldır": "Remove picture",
  "{kind}: {title}, s. {page}. Tıklayınca PDF'te gösterir; silerseniz bağlantı da silinir.": "{kind}: {title}, p. {page}. Click to show it in the PDF; deleting it deletes the link too.",
  "s.{page}": "p.{page}",

  // Highlight shapes and colours
  "Düz": "Flat",
  "Fırça": "Brush",
  "Dalgalı": "Wavy",
  "Kavisli": "Curved",
  "Kıyı": "Shore",
  "Nane": "Mint",
  "Deniz": "Sea",
  "Limon": "Lemon",
  "Şeftali": "Peach",
  "Gül": "Rose",
  "Lavanta": "Lavender",

  // Adding a PDF
  "PDF dosyası": "PDF file",
  "PDF'teki bilgiler okunuyor…": "Reading details from the PDF…",
  "Kaynak başlığı": "Source title",
  "Yazarlar": "Authors",
  "Yazar: Soyad, Ad; Soyad, Ad": "Authors: Surname, Name; Surname, Name",
  "Yıl": "Year",
  "Bilgiler PDF'ten alındı, kontrol edip düzeltebilirsiniz.": "These details were read from the PDF; check and correct them if needed.",
  "PDF'i kaydet": "Save PDF",

  // Paraphrase / quote window
  "Öneriler alınamadı.": "Suggestions could not be loaded.",
  "Alıntı ekle": "Add quote",
  "Neden bu alıntıyı alıyorum? (sonradan hatırlamak için)": "Why am I taking this quote? (to remember later)",
  "Ör. Giriş bölümünde yöntem seçimini desteklemek için": "E.g. to support the choice of method in the introduction",
  "Paraphrase dili": "Paraphrase language",
  "Türkçe": "Turkish",
  "İngilizce": "English",
  "Kaynağın dilinde": "Source's language",
  "Kopyalandı": "Copied",
  "İsteği kopyala": "Copy request",
  "Öneriler hazırlanıyor…": "Preparing suggestions…",
  "Alternatifler öner": "Suggest alternatives",
  "Yeniden öner": "Suggest again",
  "API anahtarım var": "I have an API key",
  "İsteği ChatGPT'ye ya da Claude'a yapıştırın, beğendiğiniz cevabı aşağıdaki kutuya yapıştırın.": "Paste the request into ChatGPT or Claude, then paste the answer you like into the box below.",
  "Benim paraphrase'im (yazın ya da bir öneriyi yapıştırıp düzenleyin)": "My paraphrase (write it, or paste a suggestion and edit it)",
  "Fikri kendi akademik cümlelerinizle yazın": "Write the idea in your own academic sentences",
  "Eklenecek bölüm": "Add to section",
  "Ekleniyor…": "Adding…",
  "Referansla ekle": "Add with reference",

  // Settings
  "Ayarlar": "Settings",
  "Dil": "Language",
  "Programın dili": "Program language",
  "Dil değişince program yeniden yüklenir; yazdıklarınız kaybolmaz.": "The program reloads when the language changes; nothing you wrote is lost.",
  "Paraphrase önerileri": "Paraphrase suggestions",
  "Paraphrase önerileri Claude yapay zekâsıyla hazırlanır. Bunun için bir Anthropic API anahtarı gerekir (console.anthropic.com adresinden alınır). Anahtar yalnızca bu bilgisayarda saklanır; öneri isterken seçtiğiniz metin Anthropic'e gönderilir.": "Paraphrase suggestions are written by the Claude AI. This needs an Anthropic API key (from console.anthropic.com). The key is stored on this computer only; when you ask for suggestions, the selected text is sent to Anthropic.",
  "Bir anahtar kayıtlı. Değiştirmek için yenisini girin, silmek için boş bırakıp kaydedin.": "A key is saved. Enter a new one to change it, or leave the field empty and save to delete it.",
  "Henüz anahtar girilmedi.": "No key entered yet.",
  "Anthropic API anahtarı": "Anthropic API key",
  "Kaydet": "Save",
  "Resim yazıları": "Picture captions",
  "Resimlerin altındaki numara": "Number under pictures",
  "İlk sayı bölümün sırası, ikincisi o bölümdeki resmin sırasıdır. Word'e aktarınca Word'ün kendi \"Resim Yazısı\" olarak gelir; Word'de şekiller listesi de oluşturabilirsiniz.": "The first number is the section's position, the second the picture's position in that section. Exported to Word they become Word's own captions, so you can also make a list of figures in Word.",
  "Açılış": "Start-up",
  "Bilgisayar açılınca programı başlat": "Start the program when the computer starts",
  "Program her açılışta en son çalıştığınız projeye, bölüme, PDF'e ve sayfaya döner. Yazdıklarınız ve notlarınız siz yazarken kaydedilir.": "Each time it opens, the program returns to the project, section, PDF and page you last worked on. Your writing and notes are saved as you type.",
  "Otomatik güncelleme": "Automatic updates",
  "Güncellemeler gizli GitHub deposundan indirilir. Bunun için GitHub'da oluşturduğunuz, yalnızca okuma izni olan erişim anahtarını buraya bir kez girin. Anahtar yalnızca bu bilgisayarda saklanır.": "If the update repository on GitHub is private, enter a read-only access token you created on GitHub here once. The token is stored on this computer only.",
  "GitHub erişim anahtarı": "GitHub access token",
  "Kaydedildi. Program güncellemeleri bu anahtarla kontrol edecek.": "Saved. The program will check for updates with this token.",
  "Anahtar silindi.": "Token deleted.",
  "Son kontrol ({at}): {message}": "Last check ({at}): {message}",

  // Request copied for a chat assistant
  "metnin kendi dilinde": "in the passage's own language",
  "Aşağıdaki akademik alıntıyı {target} olarak 4 farklı şekilde paraphrase et.": "Paraphrase the academic quote below {target} in 4 different ways.",
  "Anlamı, iddiaları ve temkinli ifadeleri aynen koru; yeni bilgi, örnek ya da yorum ekleme.": "Keep the meaning, claims and hedging exactly; do not add new information, examples or commentary.",
  "Seçenekler yaklaşım olarak farklı olsun: yakın akademik ifade, cümle yapısı değiştirilmiş hali, kısa özet ve daha sade bir anlatım.": "Make the options differ in approach: a close academic rewording, a version with a changed sentence structure, a short summary and a plainer wording.",
  "Teknik terimler ve özel adlar dışında alıntıdan art arda dörtten fazla kelime kopyalama. Kaynak, tırnak işareti veya sayfa numarası ekleme.": "Apart from technical terms and proper names, do not copy more than four words in a row from the quote. Do not add a citation, quotation marks or page number.",
  "Bu alıntıyı şu amaçla kullanıyorum: {note}": "I am using this quote for: {note}",
  "Alıntı:": "Quote:",

  // Project files
  "Proje dosyası açılamadı.": "The project file could not be opened.",
  "📂 Proje dosyası aç…": "📂 Open project file…",
  "Başka bilgisayarda kaydedilmiş bir proje dosyasını (.rwproje) yeni proje olarak açar": "Opens a project file (.rwproje) saved on another computer as a new project",
  "Açılıyor…": "Opening…",
  "\"{name}\" projesi için kaydetme penceresi açılıyor. Dosyayı istediğiniz yere (ör. USB belleğe) kaydedin.": "The save window for \"{name}\" is opening. Save the file wherever you like (e.g. a USB stick).",
  "📁 Dosya": "📁 File",
  "Dosya": "File",
  "💾 Projeyi dosyaya kaydet…": "💾 Save project to file…",
  "Proje dosyası yazınızı, PDF'leri, alıntıları, notları ve resimleri birlikte saklar. Başka bilgisayarda “Proje dosyası aç” ile açabilirsiniz.": "A project file keeps your writing, PDFs, quotes, notes and pictures together. Open it on another computer with “Open project file”.",
  "Proje": "Project",
  "Proje bulunamadı.": "Project not found.",
  "Bu dosya bir Research Workspace proje dosyası değil.": "This file is not a Research Workspace project file.",
  "Bu proje dosyası programın daha yeni bir sürümüyle kaydedilmiş. Önce programı güncelleyin.": "This project file was saved by a newer version of the program. Update the program first.",
  "Proje dosyasında bir PDF eksik: {name}": "A PDF is missing from the project file: {name}",
  "Proje dosyasındaki bir PDF bozuk: {name}": "A PDF in the project file is damaged: {name}",
  "Proje dosyasındaki bir PDF okunamadı.": "A PDF in the project file could not be read.",
  "Proje dosyasındaki bölümler okunamadı.": "The sections in the project file could not be read.",
  "Proje dosyası oluşturulamadı.": "The project file could not be created.",
  "Proje dosyası çok büyük.": "The project file is too large.",
  "Proje dosyası boş.": "The project file is empty.",

  // Colours menu
  "Gündüz moduna geç": "Switch to day mode",
  "Gece moduna geç (kahverengi zemin, krem yazı)": "Switch to night mode (brown page, cream text)",
  "☀ Gündüz": "☀ Day",
  "🌙 Gece": "🌙 Night",
  "Zemin ve yazı rengi": "Page and text colour",
  "Zemin rengi": "Page colour",
  "Koyu": "Darker",
  "Açık": "Lighter",
  "Kâğıt dokusu": "Paper texture",
  "Hafif": "Subtle",
  "Belirgin": "Strong",
  "Yazı rengi": "Text colour",
  "Otomatik (zemine göre)": "Automatic (to suit the page)",
  "Otomatik": "Automatic",
  "Varsayılana dön": "Back to default",
  "Beyaz": "White",
  "Krem": "Cream",
  "Adaçayı": "Sage",
  "Bej": "Beige",
  "Hasır": "Straw",
  "Kahve (gece)": "Coffee (night)",
  "Siyah": "Black",
  "Lacivert": "Navy",
  "Bordo": "Burgundy",
  "Bitter çikolata": "Dark chocolate",

  // Reading screen and PDF reader
  "← Yazmaya dön": "← Back to writing",
  "Yazma ekranına dön": "Back to the writing screen",
  "Okumak için önce soldaki Kaynaklar bölümünden bir PDF ekleyin.": "To read, first add a PDF under Sources on the left.",
  "Not kaydedilemedi. Lütfen tekrar deneyin.": "The note could not be saved. Please try again.",
  "Bu not silinsin mi?": "Delete this note?",
  "Not silinemedi. Lütfen tekrar deneyin.": "The note could not be deleted. Please try again.",
  "Okunan PDF": "PDF being read",
  "İçindekiler": "Contents",
  "Küçült": "Zoom out",
  "Büyüt": "Zoom in",
  "Notlar": "Notes",
  "Sayfa {page} için not": "Note for page {page}",
  "Seçili metni çıkar": "Remove the selected text",
  "Yeni not": "New note",
  "Notunuzu yazın…": "Write your note…",
  "Metni seçip sağ tıklayarak o kısma not ekleyebilir ya da paraphrase yapabilirsiniz.": "Select text and right-click to add a note to that passage or paraphrase it.",
  "Bu PDF için henüz not yok.": "No notes for this PDF yet.",
  "Notu düzenle": "Edit note",
  "Sayfa {page}'e git": "Go to page {page}",
  "Düzenle": "Edit",
  "Sil": "Delete",
  "Alıntı olarak ekle": "Add as quote",
  "Not ekle": "Add note",
  "PDF açılamadı.": "The PDF could not be opened.",
  "PDF içindekiler": "PDF contents",
  "İçindekiler: bir başlığa git…": "Contents: go to a heading…",
  "PDF yükleniyor…": "Loading PDF…",

  // Paraphrase suggestions (server)
  "Öneriler için önce Ayarlar'dan bir Anthropic API anahtarı girin.": "For suggestions, first enter an Anthropic API key in Settings.",
  "Bu metin için öneri üretilemedi. Kendi paraphrase'inizi yazabilirsiniz.": "No suggestions could be made for this text. You can write your own paraphrase.",
  "API anahtarı geçersiz. Ayarlar'dan kontrol edin.": "The API key is not valid. Check it in Settings.",
  "Çok fazla istek gönderildi, biraz sonra tekrar deneyin.": "Too many requests; try again in a little while.",
  "Öneriler için internet bağlantısı gerekiyor.": "Suggestions need an internet connection.",
  "Öneri servisi hata verdi ({status}).": "The suggestion service returned an error ({status}).",

  // Word export
  "[Resim Word'e aktarılamadı]": "[The picture could not be exported to Word]",
  "Kaynakça": "Bibliography"
};
