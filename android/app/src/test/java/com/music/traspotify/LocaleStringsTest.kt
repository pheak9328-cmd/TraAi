package com.music.traspotify

import com.music.traspotify.ui.components.IMPLEMENTED_LANGUAGE_TAGS
import com.music.traspotify.ui.components.SUPPORTED_LANGUAGES
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.w3c.dom.Document
import org.w3c.dom.Element
import java.io.File
import javax.xml.parsers.DocumentBuilderFactory

/**
 * Translations, checked against the files that exist rather than against a wish.
 *
 * The rule this guards is unchanged: a language the app offers must translate
 * every key in `values/strings.xml`, because a missing key does not crash — it
 * falls back to English mid-screen. What changed is where the list comes from.
 * This test used to be parameterised over all seventeen languages the picker
 * offered, which meant it failed on a tree with no translation catalogues at all
 * and could never pass in CI. It now discovers the catalogues on disk and holds
 * three things together:
 *
 * 1. every catalogue that exists is complete,
 * 2. every language declared implemented ([IMPLEMENTED_LANGUAGE_TAGS]) has one,
 * 3. every catalogue belongs to a language the app offers.
 *
 * Adding a half-finished `values-es/strings.xml` therefore fails here, and so
 * does adding a full one without exposing it in the picker.
 */
class LocaleStringsTest {

    companion object {
        private val resDir: File by lazy {
            val projectRoot = File(".").canonicalFile
            if (File(projectRoot, "app/src/main/res").exists()) {
                File(projectRoot, "app/src/main/res")
            } else {
                File(projectRoot, "src/main/res")
            }
        }

        private fun parse(file: File): Document =
            DocumentBuilderFactory.newInstance().newDocumentBuilder().parse(file)

        /** Keys that need translating: `translatable="false"` entries are excluded. */
        private fun translatableKeys(doc: Document): Set<String> {
            val keys = mutableSetOf<String>()
            for (tagName in listOf("string", "plurals", "string-array")) {
                val nodes = doc.getElementsByTagName(tagName)
                for (i in 0 until nodes.length) {
                    val element = nodes.item(i) as Element
                    if (element.getAttribute("translatable") == "false") continue
                    val name = element.getAttribute("name")
                    if (name.isNotEmpty()) keys.add(name)
                }
            }
            return keys
        }

        private val baseKeys: Set<String> by lazy {
            translatableKeys(parse(File(resDir, "values/strings.xml")))
        }

        /**
         * App language tags are BCP-47 (`zh-CN` / `zh-TW`) while Android
         * resource directories use `-r` regions (`values-zh`, `values-zh-rTW`).
         * Mirrors what Android resolves at runtime: Simplified is the bare
         * `zh` catalogue, Traditional is `zh-rTW`.
         */
        internal fun tagToQualifier(tag: String): String = when (tag) {
            "zh-CN" -> "zh"
            "zh-TW" -> "zh-rTW"
            else -> tag
        }

        /** A locale qualifier: `es`, `pt`, `zh-rTW`, `b+zh+Hant` — not `night`, not `v31`. */
        private fun isLocaleQualifier(qualifier: String): Boolean =
            qualifier.matches(Regex("[a-z]{2,3}(-r[A-Z]{2})?")) || qualifier.startsWith("b+")

        /** Qualifier -> catalogue file, for every `values-*` that is a language. */
        internal fun catalogues(): Map<String, File> {
            val dirs = resDir.listFiles { file -> file.isDirectory && file.name.startsWith("values-") }
                ?: return emptyMap()
            return dirs
                .map { it.name.removePrefix("values-") to File(it, "strings.xml") }
                .filter { (qualifier, _) -> isLocaleQualifier(qualifier) }
                .toMap()
        }
    }

    @Test
    fun baseCatalogue_parsesAndHasKeys() {
        // Without this, every other test in this class could pass by comparing
        // two empty sets.
        assertTrue("values/strings.xml must exist", File(resDir, "values/strings.xml").exists())
        assertTrue("values/strings.xml must contain translatable keys", baseKeys.size > 100)
    }

    @Test
    fun everyCatalogueOnDisk_isComplete() {
        val incomplete = mutableMapOf<String, Set<String>>()
        for ((qualifier, file) in catalogues()) {
            if (!file.exists()) {
                incomplete[qualifier] = baseKeys
                continue
            }
            val missing = baseKeys - translatableKeys(parse(file))
            if (missing.isNotEmpty()) incomplete[qualifier] = missing
        }
        assertEquals(
            "these catalogues are missing keys from values/strings.xml: $incomplete",
            emptyMap<String, Set<String>>(),
            incomplete,
        )
    }

    @Test
    fun everyImplementedLanguage_hasACatalogue() {
        val missing = IMPLEMENTED_LANGUAGE_TAGS.filter { tag ->
            tag != "en" && catalogues()[tagToQualifier(tag)]?.exists() != true
        }
        assertEquals(
            "these languages are declared implemented but have no values-<qualifier>/strings.xml: $missing",
            emptyList<String>(),
            missing,
        )
    }

    @Test
    fun everyCatalogue_belongsToAnOfferedLanguage() {
        val offered = IMPLEMENTED_LANGUAGE_TAGS.map { tagToQualifier(it) }.toSet()
        val orphans = catalogues().keys - offered
        assertEquals(
            "these catalogues exist but their language is not in IMPLEMENTED_LANGUAGE_TAGS, so nothing offers it: $orphans",
            emptySet<String>(),
            orphans,
        )
    }

    @Test
    fun theOfferedList_isASubsetOfThePlannedList() {
        val planned = SUPPORTED_LANGUAGES.map { it.tag }.toSet()
        val unknown = IMPLEMENTED_LANGUAGE_TAGS - planned
        assertEquals(
            "IMPLEMENTED_LANGUAGE_TAGS names languages SUPPORTED_LANGUAGES does not: $unknown",
            emptySet<String>(),
            unknown,
        )
        // English is the base catalogue and is always available.
        assertTrue(IMPLEMENTED_LANGUAGE_TAGS.contains("en"))
    }
}
