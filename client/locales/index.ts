import zh from './zh.json'
import en from './en.json'
import ja from './ja.json'
import es from './es.json'
import fr from './fr.json'
import de from './de.json'
import ru from './ru.json'
import pt from './pt.json'

export const dictionaries={zh,en,ja,es,fr,de,ru,pt}
export const aliases=[...new Set(Object.values(dictionaries).flatMap(d=>[d['shortcut.toggle'],d['shortcut.alias']]))]
