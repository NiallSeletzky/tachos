# Consolidated Flux VPS Caddyfile (82.38.198.46)
# Activate during Phase 2 cutover once ai.tachos.co.uk and ai.codey.info DNS A records
# are switched from Spark (82.38.198.37) to Flux (82.38.198.46).

hub.tachos.co.uk {
    encode zstd gzip
    header {
        Strict-Transport-Security "max-age=31536000; includeSubDomains"
        X-Content-Type-Options "nosniff"
        Referrer-Policy "strict-origin-when-cross-origin"
        X-Robots-Tag "noindex, nofollow"
        -Server
    }
    handle /ops* {
        reverse_proxy 127.0.0.1:3199
    }
    handle {
        reverse_proxy 127.0.0.1:3200
    }
}

ai.tachos.co.uk {
    encode zstd gzip
    header {
        Strict-Transport-Security "max-age=31536000; includeSubDomains"
        X-Content-Type-Options "nosniff"
        Referrer-Policy "strict-origin-when-cross-origin"
        -Server
    }
    handle /ops* {
        reverse_proxy 127.0.0.1:3199
    }
    handle {
        reverse_proxy 127.0.0.1:3100
    }
}

ai.codey.info {
    encode zstd gzip
    header {
        Strict-Transport-Security "max-age=31536000; includeSubDomains"
        X-Content-Type-Options "nosniff"
        Referrer-Policy "strict-origin-when-cross-origin"
        -Server
    }
    reverse_proxy 127.0.0.1:4180
}
