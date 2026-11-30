# Khmer Language References for AI
## 20 GitHub/HuggingFace repositories with Khmer words, dictionaries, and NLP data

### 1. seanghay/khmer-dictionary-44k (HuggingFace)
- **URL:** https://huggingface.co/datasets/seanghay/khmer-dictionary-44k
- **Content:** 44,706 entries from RAC Khmer Dictionary 2022 (Royal Academy of Cambodia)
- **Format:** CSV/Parquet with headwords, subwords, POS, pronunciation
- **License:** Research/Non-commercial only
- **Best for:** Official dictionary, spelling verification

### 2. seanghay/google-khmer-lexicon (HuggingFace)
- **URL:** https://huggingface.co/datasets/seanghay/google-khmer-lexicon
- **Content:** 69,400 Khmer lexicon entries from Google
- **Format:** Structured dataset
- **Best for:** Large vocabulary coverage

### 3. ye-kyaw-thu/khPOS (GitHub)
- **URL:** https://github.com/ye-kyaw-thu/khPOS
- **Content:** 12,000 sentences, 25,626 words with POS tags
- **Format:** Word/tag pairs based on Choun Nath dictionary
- **License:** CC BY-NC-SA 4.0
- **Best for:** POS tagging, word segmentation training

### 4. Sovichea/khmer_segmenter (GitHub)
- **URL:** https://github.com/Sovichea/khmer_segmenter
- **Content:** Dictionary-based Khmer word segmenter with Viterbi algorithm
- **Features:** Zero-dependency, Python/Rust/WASM support
- **License:** MIT (code), Non-commercial (data)
- **Best for:** Word segmentation, spell checking

### 5. Veasna-Pen/khmer-ai-language (GitHub)
- **URL:** https://github.com/Veasna-Pen/khmer-ai-language
- **Content:** AI-ready Khmer terminology reference with domain-specific terms
- **Features:** Terminology, disambiguation, reviewed examples, benchmark
- **License:** CC BY 4.0
- **Best for:** AI/LLM system prompts, RAG, accurate Khmer translations

### 6. back-kh/KSWv2-Stop-Word-Dictionary-for-Khmer-Document (GitHub)
- **URL:** https://github.com/back-kh/KSWv2-Stop-Word-Dictionary-for-Khmer-Document
- **Content:** 1,000+ Khmer stop words in multiple corpora
- **Format:** CSV files (385, 698, 715 word corpora)
- **Best for:** Text filtering, keyword extraction

### 7. vocably/km (GitHub)
- **URL:** https://github.com/vocably/km
- **Content:** Khmer words with English translations
- **Features:** Used in browser extensions and mobile apps
- **Best for:** Translation pairs, vocabulary learning

### 8. pr0meth4us/khmer-lexicon (GitHub/Zenodo)
- **URL:** https://github.com/pr0meth4us/khmer-lexicon
- **Content:** Official Cambodian government terminology (Khmer/English/French)
- **Features:** OCR-extracted, normalized, orthography checker
- **Best for:** Formal/official Khmer terminology

### 9. SrunLyheang/sync-khmer-engine (GitHub)
- **URL:** https://github.com/SrunLyheang/sync-khmer-engine
- **Content:** 1,244 words - converts romanized "Sing Khmer" to proper script
- **Features:** Fuzzy matching, syllable segmentation, reverse index
- **Best for:** Informal Khmer text normalization

### 10. Sovandeth0063/khmer_words_tokenizer (GitHub)
- **URL:** https://github.com/Sovandeth0063/khmer_words_tokenizer
- **Content:** Khmer text normalization and word tokenization library
- **Features:** NFC normalization, KCC, CRF + Trie BIES, BiMM
- **Best for:** Text preprocessing, tokenization

### 11. sokpheng001/simple-ai-model-for-khmer-lang (GitHub)
- **URL:** https://github.com/sokpheng001/simple-ai-model-for-khmer-lang
- **Content:** "Kim" - Khmer LLM with 6GB training data
- **Features:** Pretrained model, SFT, DPO, evaluation tools
- **Best for:** Khmer AI model training, conversation data

### 12. phylypo/khmer-text-data (GitHub)
- **URL:** https://github.com/phylypo/khmer-text-data
- **Content:** Khmer text datasets for BERT pretraining
- **Features:** 820+ news articles, traffic accident labeled data
- **Best for:** Classification training, BERT fine-tuning

### 13. eymenefealtun/all-words-in-all-languages (GitHub)
- **URL:** https://github.com/eymenefealtun/all-words-in-all-languages
- **Content:** 3,288 Khmer words in comma-separated format
- **Format:** Simple string array
- **Best for:** Quick word list integration

### 14. THYCHANTHA/khmer-nlp-research (GitHub)
- **URL:** https://github.com/THYCHANTHA/khmer-nlp-research
- **Content:** 8,806 Khmer Wikipedia articles (2,141,077 tokens, 96,338 terms)
- **Features:** TF-IDF, retrieval evaluation, stop word strategies
- **License:** CC BY-SA 4.0 (Wikipedia text)
- **Best for:** Large corpus, IR experiments

### 15. namae101/kroch-chhmar (GitHub)
- **URL:** https://github.com/namae101/kroch-chhmar
- **Content:** 35,883 entries - Khmer line-breaking dictionary
- **Features:** Multiple upstream sources, frequency data, POS
- **License:** MIT (permissive), Non-commercial (full)
- **Best for:** Word frequency, line breaking

### 16. VietHoang1512/khmer-nltk (GitHub)
- **URL:** https://github.com/VietHoang1512/khmer-nltk
- **Content:** Khmer NLP toolkit (word segmentation, sentence splitting)
- **Features:** Used in PrahokBART and academic research
- **License:** Apache 2.0
- **Best for:** Standard NLP pipeline

### 17. phanithlim/whisper-chan (GitHub)
- **URL:** https://github.com/phanithlim/fine-tuning-whisper
- **Content:** Fine-tuned Whisper for Khmer speech recognition
- **Features:** Custom scripts, curated datasets, training pipeline
- **Best for:** Speech-to-text, audio transcription

### 18. sbbic-khmer/aksara-khmer-word-processor (GitHub)
- **URL:** https://github.com/sbbic-khmer/aksara-khmer-word-processor
- **Content:** Web-based Khmer editor with spell/grammar checking
- **Features:** Auto word breaking, voice input, Next.js + Lexical
- **Best for:** Spell checking rules, grammar patterns

### 19. ericvida/cambodiau-dotcom (GitHub)
- **URL:** https://github.com/ericvida/cambodiau-dotcom
- **Content:** 4,000 Khmer words for reading practice
- **Features:** Progress tracking, learning interface
- **Best for:** Common vocabulary list

### 20. phylypo/segmentation-crf-khmer (GitHub)
- **URL:** https://github.com/phylypo/segmentation-crf-khmer
- **Content:** Word segmentation using CRF (98.5% accuracy)
- **Features:** Multiple batch sizes (100-10,000 articles)
- **Best for:** High-quality segmented training data

---

## How to Use These References

### For AI System Prompts
Add key terminology from `Veasna-Pen/khmer-ai-language` to system prompts:
```
When writing in Khmer, use these preferred forms:
- "authentication" → "ការផ្ទៀងផ្ទាត់អត្តសញ្ញាណ"
- "save" → "រក្សាទុក" (not "សេវ")
```

### For Spell Checking
Use the RAC dictionary from `seanghay/khmer-dictionary-44k` to validate Khmer words.

### For Word Segmentation
Use `Sovichea/khmer_segmenter` or `VietHoang1512/khmer-nltk` to properly segment Khmer text.

### For Training Data
Download corpora from `THYCHANTHA/khmer-nlp-research` (Wikipedia) and `phylypo/segmentation-crf-khmer` for fine-tuning.

### For Common Words
Use `ericvida/cambodiau-dotcom` (4,000 words) and `eymenefealtun/all-words-in-all-languages` (3,288 words) for basic vocabulary.
