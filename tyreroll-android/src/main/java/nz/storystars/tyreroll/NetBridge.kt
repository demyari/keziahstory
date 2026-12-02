package nz.storystars.tyreroll

import android.webkit.JavascriptInterface
import org.json.JSONArray
import org.json.JSONObject
import java.io.BufferedReader
import java.io.BufferedWriter
import java.io.InputStreamReader
import java.io.OutputStreamWriter
import java.net.Inet4Address
import java.net.InetSocketAddress
import java.net.NetworkInterface
import java.net.ServerSocket
import java.net.Socket
import java.util.concurrent.ExecutorService
import java.util.concurrent.Executors

/**
 * Two-player link for Tyre Roll: one phone hosts (listens on a TCP port), the other joins by IP address.
 * Works on the same Wi-Fi network or a phone hotspot; nothing goes through a server.
 *
 * The page talks to it as window.TyreNet. Messages are single lines of text (JSON made by the page),
 * passed through untouched. Events go back to the page as window.tyreNetEvent(type, data):
 *   "open" (peer address), "message" (one line), "close" (reason), "error" (reason).
 */
class NetBridge(private val emit: (type: String, data: String) -> Unit) {

    private val io: ExecutorService = Executors.newCachedThreadPool()
    private val writer: ExecutorService = Executors.newSingleThreadExecutor()
    private val lock = Any()
    private var server: ServerSocket? = null
    private var socket: Socket? = null
    private var out: BufferedWriter? = null

    /** True while a two-player session is on: the game must keep running if the player switches apps for a moment. */
    @Volatile var busy: Boolean = false
        private set

    @JavascriptInterface
    fun setBusy(on: Boolean) { busy = on }

    /** This device's local IPv4 addresses, as a JSON array (Wi-Fi / hotspot first). */
    @JavascriptInterface
    fun localIps(): String = JSONArray(findIps()).toString()

    /** Start listening. Returns {"ok":true,"port":n,"ips":[...]} or {"ok":false,"error":"..."}. */
    @JavascriptInterface
    fun host(port: Int): String {
        close()
        return try {
            val s = ServerSocket()
            s.reuseAddress = true
            s.bind(InetSocketAddress(port))
            synchronized(lock) { server = s }
            io.execute { acceptLoop(s) }
            JSONObject().put("ok", true).put("port", s.localPort).put("ips", JSONArray(findIps())).toString()
        } catch (e: Exception) {
            JSONObject().put("ok", false).put("error", e.message ?: "could not listen").toString()
        }
    }

    /** Connect to a host. Reports "open" or "error". */
    @JavascriptInterface
    fun join(ip: String, port: Int) {
        close()
        val address = ip.trim().take(100)
        io.execute {
            try {
                val s = Socket()
                s.connect(InetSocketAddress(address, port), 6000)
                attach(s)
            } catch (e: Exception) {
                emit("error", e.message ?: "could not connect")
            }
        }
    }

    /** Send one line to the other player. */
    @JavascriptInterface
    fun send(line: String) {
        if (line.length > MAX_LINE) return
        writer.execute {
            val w = synchronized(lock) { out } ?: return@execute
            try {
                w.write(line.replace('\n', ' '))
                w.write("\n")
                w.flush()
            } catch (e: Exception) {
                // the read loop notices the broken connection and reports it
            }
        }
    }

    /** Stop hosting and drop any connection. */
    @JavascriptInterface
    fun close() {
        val (srv, sock) = synchronized(lock) {
            val pair = Pair(server, socket)
            server = null
            socket = null
            out = null
            pair
        }
        try { srv?.close() } catch (e: Exception) { }
        try { sock?.close() } catch (e: Exception) { }
    }

    fun shutdown() {
        close()
        io.shutdownNow()
        writer.shutdownNow()
    }

    private fun acceptLoop(s: ServerSocket) {
        while (!s.isClosed) {
            val client = try { s.accept() } catch (e: Exception) { break }
            val busy = synchronized(lock) { socket != null }
            if (busy) {
                try { client.close() } catch (e: Exception) { }   // two players only
            } else {
                io.execute { attach(client) }
            }
        }
    }

    private fun attach(s: Socket) {
        try {
            s.tcpNoDelay = true
            s.keepAlive = true
            val w = BufferedWriter(OutputStreamWriter(s.getOutputStream(), Charsets.UTF_8))
            synchronized(lock) {
                socket = s
                out = w
            }
            emit("open", s.inetAddress?.hostAddress ?: "")
            val reader = BufferedReader(InputStreamReader(s.getInputStream(), Charsets.UTF_8))
            while (true) {
                val line = reader.readLine() ?: break
                if (line.isNotEmpty() && line.length <= MAX_LINE) emit("message", line)
            }
        } catch (e: Exception) {
            // fall through to the close report
        }
        val wasCurrent = synchronized(lock) {
            if (socket === s) {
                socket = null
                out = null
                true
            } else false
        }
        try { s.close() } catch (e: Exception) { }
        if (wasCurrent) emit("close", "connection lost")
    }

    private fun findIps(): List<String> {
        val found = ArrayList<Pair<Int, String>>()
        try {
            val interfaces = NetworkInterface.getNetworkInterfaces() ?: return emptyList()
            for (ni in interfaces) {
                if (!ni.isUp || ni.isLoopback) continue
                val name = ni.name.lowercase()
                // Wi-Fi and hotspot interfaces first, mobile data last (it is not reachable from another phone)
                val rank = when {
                    name.startsWith("wlan") || name.startsWith("ap") || name.startsWith("swlan") -> 0
                    name.startsWith("eth") || name.startsWith("usb") || name.startsWith("rndis") -> 1
                    name.startsWith("rmnet") || name.startsWith("ccmni") || name.startsWith("pdp") -> 3
                    else -> 2
                }
                for (address in ni.inetAddresses) {
                    if (address is Inet4Address && !address.isLoopbackAddress) {
                        found.add(Pair(rank, address.hostAddress ?: continue))
                    }
                }
            }
        } catch (e: Exception) {
            // no network information available
        }
        return found.sortedBy { it.first }.map { it.second }
    }

    companion object {
        const val MAX_LINE = 16000
    }
}
