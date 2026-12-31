package com.music.traspotify

import com.music.traspotify.ui.components.IMPLEMENTED_LANGUAGE_TAGS
import com.music.traspotify.ui.components.SUPPORTED_LANGUAGES
import com.music.traspotify.ui.components.availableLanguages
import com.music.traspotify.ui.components.languageDisplayNameRes
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File
import javax.xml.parsers.DocumentBuilderFactory

class LocalizationTest {

    @Test
    fun supportedLanguages_containsVietnamese() {
        val viLanguage = SUPPORTED_LANGUAGES.firstOrNull { it.tag == "vi" }
        assertNotNull("Vietnamese language must be in SUPPORTED_LANGUAGES", viLanguage)
        assertEquals(R.string.vietnamese, viLanguage?.nameRes)
        assertEquals(R.string.vietnamese, languageDisplayNameRes("vi"))
    }

    @Test
    fun availableLanguages_areTheOnesWithCatalogues() {
        // The picker shows exactly the implemented set — no row that changes
        // nothing, and no language left out of the picker.
        assertEquals(
            IMPLEMENTED_LANGUAGE_TAGS,
            availableLanguages.map { it.tag }.toSet(),
        )
        assertTrue("English is always available", availableLanguages.any { it.tag == "en" })
    }

    @Test
    fun localesConfig_matchesAvailableLanguages() {
        val projectRoot = File(".").canonicalFile
        val resDir = if (File(projectRoot, "app/src/main/res").exists()) {
            File(projectRoot, "app/src/main/res")
        } else {
            File(projectRoot, "src/main/res")
        }
        val localesConfigFile = File(resDir, "xml/locales_config.xml")
        assertTrue("locales_config.xml must exist", localesConfigFile.exists())

        val factory = DocumentBuilderFactory.newInstance()
        val builder = factory.newDocumentBuilder()
        val doc = builder.parse(localesConfigFile)
        val localeNodes = doc.getElementsByTagName("locale")

        val configuredLocales = mutableListOf<String>()
        for (i in 0 until localeNodes.length) {
            val node = localeNodes.item(i)
            val name = node.attributes.getNamedItem("android:name")?.nodeValue
            if (name != null) configuredLocales.add(name)
        }

        // Android shows what this file lists in system settings, so it has to be
        // the same set the picker offers: a locale here with no catalogue is a
        // choice that changes nothing.
        assertEquals(
            "locales_config.xml must list exactly the available languages",
            availableLanguages.map { it.tag },
            configuredLocales,
        )
        assertTrue(
            "locales_config.xml must include 'en'",
            configuredLocales.contains("en"),
        )

        // …and every one of them has to be a language the app knows a display
        // name and a plan for, even while it has no translations.
        val planned = SUPPORTED_LANGUAGES.map { it.tag }
        for (tag in configuredLocales) {
            assertTrue(
                "'$tag' is in locales_config.xml but not in SUPPORTED_LANGUAGES",
                planned.contains(tag),
            )
        }
    }
}
