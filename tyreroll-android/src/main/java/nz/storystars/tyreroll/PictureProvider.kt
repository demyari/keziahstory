package nz.storystars.tyreroll

import android.content.ContentProvider
import android.content.ContentValues
import android.content.Context
import android.database.Cursor
import android.database.MatrixCursor
import android.net.Uri
import android.os.ParcelFileDescriptor
import android.provider.OpenableColumns
import java.io.File
import java.io.FileNotFoundException

/**
 * Hands a picture the player chose to share (ShareBridge) to the app they picked: read-only, only files named like
 * tyre-roll-<time>.jpg in the app's cache folder for shared pictures, and only to an app given that one picture.
 * The project has no androidx, so this is a tiny ContentProvider of its own rather than FileProvider.
 */
class PictureProvider : ContentProvider() {

    override fun onCreate(): Boolean = true

    private fun fileFor(uri: Uri): File? {
        val ctx = context ?: return null
        val segs = uri.pathSegments
        if (segs.size != 1) return null
        val name = segs[0]
        if (!NAME.matches(name)) return null
        val f = File(File(ctx.cacheDir, DIR), name)
        return if (f.isFile) f else null
    }

    override fun getType(uri: Uri): String? {
        val name = uri.lastPathSegment ?: return null
        return when {
            !NAME.matches(name) -> null
            name.endsWith(".png") -> "image/png"
            else -> "image/jpeg"
        }
    }

    override fun openFile(uri: Uri, mode: String): ParcelFileDescriptor? {
        if (mode != "r") throw SecurityException("read only")
        val f = fileFor(uri) ?: throw FileNotFoundException(uri.toString())
        return ParcelFileDescriptor.open(f, ParcelFileDescriptor.MODE_READ_ONLY)
    }

    override fun query(uri: Uri, projection: Array<out String>?, selection: String?, selectionArgs: Array<out String>?, sortOrder: String?): Cursor? {
        val f = fileFor(uri) ?: return null
        val cols: Array<String> = projection?.filter { it == OpenableColumns.DISPLAY_NAME || it == OpenableColumns.SIZE }?.toTypedArray()
            ?: arrayOf(OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE)
        val row = arrayOfNulls<Any>(cols.size)
        cols.forEachIndexed { i, c -> row[i] = if (c == OpenableColumns.DISPLAY_NAME) f.name else f.length() }
        val cursor = MatrixCursor(cols, 1)
        cursor.addRow(row)
        return cursor
    }

    override fun insert(uri: Uri, values: ContentValues?): Uri? = null

    override fun delete(uri: Uri, selection: String?, selectionArgs: Array<out String>?): Int = 0

    override fun update(uri: Uri, values: ContentValues?, selection: String?, selectionArgs: Array<out String>?): Int = 0

    companion object {
        const val DIR = "shared"
        val NAME = Regex("^tyre-roll-\\d{1,20}\\.(jpg|png)$")
        fun authority(ctx: Context): String = ctx.packageName + ".pictures"
    }
}
