import random
import requests

# --- 1. CONFIGURACIÓN DEL MAPA CON TODOS LOS MUNICIPIOS DEL QUINDÍO ---
ciudades = [
    "Armenia",  # 0 (Nuestro punto de partida y llegada)
    "Buenavista",  # 1
    "Calarcá",  # 2
    "Circasia",  # 3
    "Córdoba",  # 4
    "Filandia",  # 5
    "Génova",  # 6
    "La Tebaida",  # 7
    "Montenegro",  # 8
    "Pijao",  # 9
    "Quimbaya",  # 10
    "Salento",  # 11
]

# Coordenadas exactas en formato (Longitud, Latitud) requeridas por OSRM
coordenadas = [
    "-75.67250,4.53889",  # Armenia
    "-75.73917,4.35972",  # Buenavista
    "-75.64083,4.52917",  # Calarcá
    "-75.63472,4.62000",  # Circasia
    "-75.68778,4.39111",  # Córdoba
    "-75.65833,4.67333",  # Filandia
    "-75.79056,4.20667",  # Génova
    "-75.78667,4.45222",  # La Tebaida
    "-75.75111,4.56528",  # Montenegro
    "-75.70556,4.33278",  # Pijao
    "-75.76306,4.62389",  # Quimbaya
    "-75.57083,4.63722",  # Salento
]


def obtener_matriz_osrm():
    print("Obteniendo distancias reales por carretera desde OSRM...")
    coordenadas_str = ";".join(coordenadas)
    url = f"http://router.project-osrm.org/table/v1/driving/{coordenadas_str}?annotations=distance"
    print(f"URL de consulta: {url}")  # Para depuración y verificación de la URL

    try:
        respuesta = requests.get(url)
        datos = respuesta.json()
        if datos["code"] == "Ok":
            # Convierte metros a kilómetros
            return [
                [round(dist / 1000, 2) for dist in fila] for fila in datos["distances"]
            ]
    except Exception as e:
        print("Error de conexión. Revisa tu internet.")
    return None


# --- 2. FUNCIONES BASE ---
def calcular_distancia(ruta, distancias):
    return sum(distancias[ruta[i]][ruta[i + 1]] for i in range(len(ruta) - 1))


# --- 3. HEURÍSTICA VORAZ ---
def vecino_mas_cercano(distancias):
    ruta = [0]
    pendientes = list(range(1, len(ciudades)))

    while pendientes:
        actual = ruta[-1]
        siguiente = min(pendientes, key=lambda c: distancias[actual][c])
        ruta.append(siguiente)
        pendientes.remove(siguiente)

    ruta.append(0)
    return ruta


# --- 4. ALGORITMO GENÉTICO ---
def crear_individuo():
    ciudades_intermedias = list(range(1, len(ciudades)))
    random.shuffle(ciudades_intermedias)
    return ciudades_intermedias


def mutar(individuo):
    idx1, idx2 = random.sample(range(len(individuo)), 2)
    individuo[idx1], individuo[idx2] = individuo[idx2], individuo[idx1]


def algoritmo_genetico(ruta_voraz, distancias, generaciones=100, tamaño_pob=50):
    poblacion = [ruta_voraz[1:-1]] + [crear_individuo() for _ in range(tamaño_pob - 1)]

    mejor_ruta_historica = ruta_voraz
    mejor_distancia = calcular_distancia(ruta_voraz, distancias)

    for _ in range(generaciones):
        poblacion.sort(key=lambda ind: calcular_distancia([0] + ind + [0], distancias))

        mejor_actual = [0] + poblacion[0] + [0]
        dist_actual = calcular_distancia(mejor_actual, distancias)
        if dist_actual < mejor_distancia:
            mejor_distancia = dist_actual
            mejor_ruta_historica = mejor_actual

        padres = poblacion[: tamaño_pob // 2]
        siguiente_generacion = padres.copy()

        while len(siguiente_generacion) < tamaño_pob:
            padre1, padre2 = random.sample(padres, 2)
            punto_corte = len(padre1) // 2
            hijo = padre1[:punto_corte]
            hijo += [c for c in padre2 if c not in hijo]

            if random.random() < 0.2:
                mutar(hijo)

            siguiente_generacion.append(hijo)

        poblacion = siguiente_generacion

    return mejor_ruta_historica


# --- 5. EJECUCIÓN PRINCIPAL ---
if __name__ == "__main__":
    print("🌍 RESOLVIENDO LA VUELTA AL QUINDÍO CON DATOS REALES\n")

    # 1. Cargar matriz de distancias reales
    distancias = obtener_matriz_osrm()

    if distancias:
        # 2. Solución Voraz
        ruta_inicial = vecino_mas_cercano(distancias)
        distancia_inicial = round(calcular_distancia(ruta_inicial, distancias), 2)
        nombres_inicial = " -> ".join([ciudades[i] for i in ruta_inicial])

        print("📍 1. Solución Heurística Voraz (Vecino Más Cercano):")
        print(f"Ruta: {nombres_inicial}")
        print(f"Distancia total: {distancia_inicial} km\n")

        # 3. Optimización Genética
        ruta_optimizada = algoritmo_genetico(ruta_inicial, distancias)
        distancia_optimizada = round(calcular_distancia(ruta_optimizada, distancias), 2)
        nombres_optimizada = " -> ".join([ciudades[i] for i in ruta_optimizada])

        print("🧬 2. Solución Optimizada (Algoritmo Genético):")
        print(f"Ruta: {nombres_optimizada}")
        print(f"Distancia total: {distancia_optimizada} km")
    else:
        print("No se pudo resolver el problema porque falló la descarga de distancias.")
